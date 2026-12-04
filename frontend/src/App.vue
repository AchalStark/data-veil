<script setup>
import { ref, computed, watch, onMounted } from "vue";
import { runPipeline } from "@/services/pipeline.js";
import { buildBenchmarkPayload, rehydrate, compareWithSnapshot } from "@/services/transformer.js";
import { inspectPayload, guardedPost, PrivacyViolation } from "@/services/payloadGuard.js";
import { decide, planPipeline } from "@/services/policyEngine.js";
import { cityToTier } from "@/services/categories.js";
import { getSnapshot, saveSnapshot, queuePayload, pendingPayloads, removePayload } from "@/services/store.js";
import FieldMap from "@/components/FieldMap.vue";
import ExecutionTimeline from "@/components/ExecutionTimeline.vue";
import PayloadInspector from "@/components/PayloadInspector.vue";
import InsightsView from "@/components/InsightsView.vue";
import AuditLog from "@/components/AuditLog.vue";
import SiteHeader from "@/components/SiteHeader.vue";
import SiteFooter from "@/components/SiteFooter.vue";

const API = import.meta.env.VITE_API_BASE ?? ""; // empty in dev: Vite proxies /api to FastAPI
const TABS = [
  { id: "upload", label: "Upload" },
  { id: "fields", label: "Field map", needsData: true },
  { id: "timeline", label: "Execution timeline", needsData: true },
  { id: "payload", label: "Payload inspector", needsData: true },
  { id: "insights", label: "Insights", needsInsights: true },
  { id: "audit", label: "Audit log" },
];

const tab = ref("upload");
const data = ref(null); // worker result; raw-derived, stays in memory only
const busy = ref(false);
const error = ref("");
const city = ref("Bengaluru");
const consent = ref(false);
const simOffline = ref(false);
const browserOnline = ref(navigator.onLine);
const latencyMs = ref(null);
const snapshot = ref(null);
const outboxCount = ref(0);
const insights = ref(null);
const meta = ref(null);
const demo = ref(null);
const status = ref("");
const audit = ref([]);
let awaitingId = null; // queued request whose server answer should replace the approximate result

const log = (kind, text, bytes) => audit.value.unshift({ at: new Date().toLocaleTimeString(), kind, text, bytes });

const online = computed(() => browserOnline.value && !simOffline.value);
const cityTier = computed(() => cityToTier(city.value));
const transform = computed(() => data.value && buildBenchmarkPayload(data.value.agg, { cityTier: cityTier.value, consent: consent.value }));
const guard = computed(() => (transform.value?.payload ? inspectPayload(transform.value.payload) : null));
const ctx = computed(() => ({
  classifications: data.value?.classifications ?? [],
  transform: transform.value,
  guard: guard.value,
  online: online.value,
  latencyMs: latencyMs.value,
  consent: consent.value,
  snapshotAvailable: !!snapshot.value,
}));
const plan = computed(() => (data.value ? planPipeline(ctx.value) : []));

async function load(text, name) {
  busy.value = true;
  error.value = "";
  insights.value = null;
  demo.value = null;
  status.value = "";
  try {
    data.value = await runPipeline(text);
    log("LOCAL", `Parsed, classified and aggregated ${data.value.rowCount} rows in a Web Worker (${data.value.ms} ms); analysing ${data.value.agg.period}`);
    tab.value = "fields";
  } catch (e) {
    data.value = null;
    error.value = `Could not read ${name}: ${e.message}`;
  } finally {
    busy.value = false;
  }
}
const onFile = async (e) => { const f = e.target.files[0]; if (f) await load(await f.text(), f.name); };
const useSample = async () => load(await (await fetch("/sample-statement.csv")).text(), "the sample statement");
async function trySample() {
  document.getElementById("demo")?.scrollIntoView({ behavior: "smooth" });
  await useSample();
}

function show(result) {
  insights.value = rehydrate(result, data.value.agg);
  meta.value = {
    approximate: !!result.approximate,
    version: result.benchmark_version,
    fetchedAt: result.approximate ? snapshot.value?.fetchedAt : null,
  };
}

// Nothing leaves in a local comparison, so every category can be used (no group-size merge).
function localCompare() {
  const local = buildBenchmarkPayload(data.value.agg, { cityTier: cityTier.value, minGroup: 1 }).payload;
  return local && snapshot.value ? compareWithSnapshot(local, snapshot.value) : null;
}

async function send(payload) {
  const { res, bytesSent } = await guardedPost(`${API}/api/v1/analyze`, payload);
  log("REMOTE", `POST /api/v1/analyze → ${res.status}`, bytesSent);
  if (res.status >= 500) throw new Error(`server error ${res.status}`);
  if (!res.ok) throw Object.assign(new Error(`server rejected the payload (${res.status})`), { rejected: true });
  return res.json();
}

async function enqueue(payload) {
  await queuePayload(payload);
  awaitingId = payload.request_id;
  outboxCount.value = (await pendingPayloads()).length;
  log("QUEUE", `Saved minimized payload ${payload.request_id.slice(0, 8)} to the IndexedDB outbox`);
}

async function compare() {
  demo.value = null;
  status.value = "";
  const d = decide("benchmark_compare", ctx.value);
  log(d.execution, `Compare with similar households → ${d.execution}${d.followUp ? ` then ${d.followUp}` : ""}: ${d.reasons.join("; ")}`);
  // Fresh id per attempt, so a direct send and an outbox copy are never the same request.
  const payload = transform.value.payload && { ...transform.value.payload, request_id: crypto.randomUUID() };

  if (d.execution === "REMOTE") {
    try {
      show(await send(payload));
      awaitingId = null; // a fresher answer is already on screen
      tab.value = "insights";
      flush(); // server is reachable again: deliver anything queued earlier
      return;
    } catch (e) {
      if (e instanceof PrivacyViolation || e.rejected) {
        log("BLOCK", e.message);
        status.value = e.message;
        return;
      }
      log("QUEUE", `Server unreachable (${e.name === "AbortError" ? "4 s timeout" : e.message}); falling back`);
      await enqueue(payload);
      const approx = localCompare();
      if (approx) { show(approx); tab.value = "insights"; } else status.value = "Saved to the outbox; the result arrives when the server is reachable.";
      return;
    }
  }
  if (d.execution === "QUEUE" || d.followUp === "QUEUE") await enqueue(payload);
  if (d.execution === "HYBRID") {
    show(localCompare());
    tab.value = "insights";
  } else {
    status.value = `${d.execution}: ${d.reasons.join("; ")}`;
  }
}

let flushing = false;
async function flush() {
  if (flushing || !online.value) return;
  flushing = true;
  try {
    for (const p of await pendingPayloads()) {
      try {
        const result = await send(p);
        await removePayload(p.request_id);
        log("REMOTE", `Outbox: delivered ${p.request_id.slice(0, 8)}`);
        if (p.request_id === awaitingId && data.value) show(result); // exact answer replaces the approximate one
      } catch (e) {
        if (!(e instanceof PrivacyViolation || e.rejected)) break; // still unreachable: retry on the next online event
        await removePayload(p.request_id);
        log("BLOCK", `Outbox: dropped ${p.request_id.slice(0, 8)}: ${e.message}`);
      }
    }
  } finally {
    flushing = false;
    outboxCount.value = (await pendingPayloads()).length;
  }
}

async function refreshSnapshot() {
  snapshot.value ??= (await getSnapshot()) ?? null;
  if (!online.value) return;
  const t0 = performance.now();
  try {
    // Public data, and the request carries nothing about the user, so it does not need guardedPost().
    const res = await fetch(`${API}/api/v1/benchmarks/snapshot`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const snap = { ...(await res.json()), fetchedAt: new Date().toISOString() };
    latencyMs.value = Math.round(performance.now() - t0);
    await saveSnapshot(snap);
    snapshot.value = snap;
    log("REMOTE", `GET public benchmark snapshot (${latencyMs.value} ms); none of your data sent`, 0);
  } catch (e) {
    latencyMs.value = null;
    log("LOCAL", `Benchmark snapshot not reachable (${e.message}); ${snapshot.value ? "using cached copy" : "no cached copy yet"}`);
  }
}

async function injectAccount() {
  const bad = structuredClone(transform.value.payload);
  bad.data.account_number = "50100234567"; // fixed fake value, never one from the user's file
  try {
    await guardedPost(`${API}/api/v1/analyze`, bad);
    demo.value = { title: "Unexpected: the guard let it through", execution: "ERROR", reasons: [] };
  } catch (e) {
    if (!(e instanceof PrivacyViolation)) throw e;
    demo.value = {
      title: "Payload with an account number was not sent",
      execution: "BLOCK",
      reasons: e.violations.map((v) => `${v.path} — ${v.rule}: ${v.detail}`),
    };
    log("BLOCK", `Injected account number stopped by payload guard before any request (${e.violations.length} violation(s))`, 0);
  }
}

function backupRaw() {
  const d = decide("cloud_backup_raw", ctx.value);
  demo.value = { title: "Raw CSV backup refused by the policy engine", execution: d.execution, reasons: d.reasons };
  log(d.execution, `Back up raw CSV → ${d.execution}: ${d.reasons.join("; ")}`, 0);
}

watch(online, (now) => {
  log(now ? "REMOTE" : "QUEUE", now ? "Back online" : "Went offline");
  if (now) refreshSnapshot().then(flush);
});

onMounted(async () => {
  window.addEventListener("online", () => (browserOnline.value = true));
  window.addEventListener("offline", () => (browserOnline.value = false));
  outboxCount.value = (await pendingPayloads()).length;
  await refreshSnapshot();
  flush();
});
</script>

<template>
  <SiteHeader @try="trySample" />

  <section id="demo" class="section demo">
    <div class="container">
      <p class="eyebrow">Live demo</p>
      <h2 class="section-title">Try it on a real statement</h2>
      <p class="section-lede">Everything below runs in this tab. Open your browser's network panel and watch: one small request, or none.</p>

      <div class="app-window">
        <div class="window-bar">
          <span class="lights" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="window-title">Processed on this device</span>
          <p class="pill" role="status">
            <span class="dot" :class="online ? 'on' : 'off'" aria-hidden="true"></span>
            {{ online ? "Online" : "Offline" }} · {{ outboxCount }} queued
          </p>
        </div>

        <section class="controls" aria-label="Analysis settings">
          <label class="field">City <input v-model="city" size="12" /> <span class="muted">only <strong>{{ cityTier }}</strong> is used</span></label>
          <label><input type="checkbox" v-model="consent" /> I agree to send category shares and bands for comparison</label>
          <label><input type="checkbox" v-model="simOffline" /> Simulate offline</label>
          <button type="button" class="primary" :disabled="!data" @click="compare">Compare with similar households</button>
          <p v-if="status" class="status" role="status">{{ status }}</p>
        </section>

        <nav class="tabs" role="tablist">
          <button v-for="t in TABS" :key="t.id" type="button" role="tab" :aria-selected="tab === t.id"
                  :disabled="(t.needsData && !data) || (t.needsInsights && !insights)" @click="tab = t.id">{{ t.label }}</button>
        </nav>

        <main class="window-body">
          <section v-if="tab === 'upload'" class="card upload">
            <h3>Load a bank statement</h3>
            <p class="muted">A CSV with <code>date</code>, <code>description</code>, <code>amount</code> and <code>type</code> columns. It is read here and never uploaded.</p>
            <div class="upload-actions">
              <label class="file primary">Choose CSV <input type="file" accept=".csv,text/csv" @change="onFile" /></label>
              <button type="button" @click="useSample">Use sample statement</button>
            </div>
            <p v-if="busy" role="status">Reading in a Web Worker…</p>
            <p v-if="error" class="error" role="alert">{{ error }}</p>
          </section>
          <FieldMap v-else-if="tab === 'fields'" :columns="data.classifications" />
          <ExecutionTimeline v-else-if="tab === 'timeline'" :steps="plan" />
          <PayloadInspector v-else-if="tab === 'payload'" :naive-bytes="data.naiveBytes" :naive-preview="data.naivePreview"
                            :row-count="data.rowCount" :classifications="data.classifications" :transform="transform" :guard="guard" :demo="demo"
                            @inject="injectAccount" @backup="backupRaw" />
          <InsightsView v-else-if="tab === 'insights'" :insights="insights" :meta="meta" />
          <AuditLog v-else :entries="audit" />
        </main>
      </div>
    </div>
  </section>

  <SiteFooter @try="trySample" />
</template>
