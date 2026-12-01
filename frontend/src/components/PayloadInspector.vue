<script setup>
import { computed } from "vue";
import { byteSize } from "@/services/transformer.js";

const props = defineProps({
  naiveBytes: Number, naivePreview: Object, rowCount: Number, classifications: Array,
  transform: Object, guard: Object, demo: Object,
});
defineEmits(["inject", "backup"]);

const payloadBytes = computed(() => (props.transform?.payload ? byteSize(props.transform.payload) : 0));
const sensitive = computed(() => props.classifications.filter((c) => c.level !== "SAFE"));
const identifiers = computed(() => sensitive.value.filter((c) => c.level === "HIGH" || c.level === "CRITICAL").map((c) => c.column));
</script>

<template>
  <div class="cols">
    <section class="card">
      <h3>What a typical app would send</h3>
      <p class="big">{{ naiveBytes.toLocaleString() }} bytes</p>
      <p><span class="badge HIGH">{{ sensitive.length }} of {{ classifications.length }} columns sensitive</span>
        <template v-if="identifiers.length">identifiers: <code>{{ identifiers.join(", ") }}</code></template></p>
      <p class="muted">All {{ rowCount }} rows with descriptions, amounts, account number and email. Built only to measure it; never sent. First 2 rows:</p>
      <pre>{{ JSON.stringify(naivePreview, null, 2) }}</pre>
    </section>
    <section class="card">
      <h3>What DataVeil sends</h3>
      <template v-if="transform.payload">
        <p class="big">{{ payloadBytes.toLocaleString() }} bytes
          <span class="muted">({{ Math.round(naiveBytes / payloadBytes) }}× smaller)</span></p>
        <p class="muted">Whole-percent category shares and bands. No rupees, merchants or identifiers.</p>
        <pre>{{ JSON.stringify(transform.payload, null, 2) }}</pre>
      </template>
      <p v-else>Nothing can be sent: {{ transform.report.reason }}</p>
    </section>
  </div>

  <section class="card">
    <h3>Transformations applied</h3>
    <ul>
      <li v-for="t in transform.report.transforms" :key="t.field"><strong>{{ t.field }}</strong> → {{ t.technique }} → <code>{{ t.output }}</code></li>
      <li v-for="s in transform.report.suppressed" :key="s.category">
        <strong>{{ s.category }}</strong> had {{ s.count }} transaction(s), fewer than {{ transform.report.minGroup }}: {{ s.action }}
      </li>
    </ul>
    <h3>Payload guard</h3>
    <p v-if="!guard">No payload to inspect.</p>
    <p v-else-if="guard.ok"><span class="badge SAFE">PASS</span> Shape matches the allowlist; no sensitive pattern in any key or value.</p>
    <ul v-else><li v-for="v in guard.violations" :key="v.path + v.rule"><code>{{ v.path }}</code> {{ v.rule }}: {{ v.detail }}</li></ul>
  </section>

  <section class="card">
    <h3>Try to leak data</h3>
    <p class="muted">Both attempts are stopped in the browser before any network request.</p>
    <button type="button" :disabled="!transform.payload" @click="$emit('inject')">Inject account number into payload</button>
    <button type="button" @click="$emit('backup')">Back up raw CSV to cloud</button>
    <div v-if="demo" class="blocked" role="status">
      <p><span class="badge BLOCK">{{ demo.execution }}</span> <strong>{{ demo.title }}</strong></p>
      <ul><li v-for="r in demo.reasons" :key="r">{{ r }}</li></ul>
    </div>
  </section>
</template>
