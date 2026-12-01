// Privacy-aware execution planner.
// Every operation is registered with what it needs. decide() picks where it runs
// at RUNTIME from: the fields actually detected, group sizes, the guard result,
// connectivity / latency, consent, and whether a cached snapshot exists.
// There is no "run anywhere" mode: unregistered operations are blocked.

export const EXECUTION = {
  LOCAL: "LOCAL",     // runs in the browser on raw data
  REMOTE: "REMOTE",   // minimized payload sent to the server
  HYBRID: "HYBRID",   // public server data (cached snapshot) + local computation
  QUEUE: "QUEUE",     // minimized payload stored in the outbox until online
  BLOCK: "BLOCK",     // refused, with the reason shown
};

export const OPERATIONS = {
  parse_csv:               { label: "Parse CSV",                    readsRaw: true,  needsServerKnowledge: false },
  classify_fields:         { label: "Classify fields",              readsRaw: true,  needsServerKnowledge: false },
  categorize_transactions: { label: "Categorize transactions",      readsRaw: true,  needsServerKnowledge: false },
  compute_aggregates:      { label: "Compute monthly aggregates",   readsRaw: true,  needsServerKnowledge: false },
  benchmark_compare:       { label: "Compare with similar households", readsRaw: false, needsServerKnowledge: true, localFallback: "snapshot" },
  rehydrate_insights:      { label: "Explain insights",             readsRaw: true,  needsServerKnowledge: false },
  // Demo of a request the policy can never allow:
  cloud_backup_raw:        { label: "Back up raw CSV to cloud",     readsRaw: true,  needsServerKnowledge: true, sendsRaw: true },
};

/**
 * @param {string} op  key of OPERATIONS
 * @param {object} ctx {
 *   classifications: [{column, level}],   // from classifier
 *   transform: {status, report} | null,   // from buildBenchmarkPayload
 *   guard: {ok, violations} | null,       // from inspectPayload
 *   online: boolean, latencyMs: number|null, slowThresholdMs: number,
 *   consent: boolean, snapshotAvailable: boolean,
 * }
 * @returns {{operation, label, execution, followUp, reasons: string[], factors: object}}
 */
export function decide(op, ctx = {}) {
  const spec = OPERATIONS[op];
  const out = (execution, reasons, followUp = null) => ({
    operation: op, label: spec?.label ?? op, execution, followUp, reasons, factors: summarize(ctx),
  });

  if (!spec) return out(EXECUTION.BLOCK, ["operation has no registered policy"]);

  const sensitive = (ctx.classifications || []).filter((c) => c.level !== "SAFE");
  const critical = sensitive.filter((c) => c.level === "CRITICAL" || c.level === "HIGH").map((c) => c.column);

  // Anything that would send raw sensitive columns is refused outright.
  if (spec.sendsRaw) {
    return out(EXECUTION.BLOCK, [
      critical.length
        ? `would transmit raw identifiers: ${critical.join(", ")}`
        : "would transmit raw records; no policy allows that",
    ]);
  }

  // Work on raw data with no need for server knowledge: always local.
  if (!spec.needsServerKnowledge) {
    const why = critical.length
      ? `reads ${critical.join(", ")} (identifiers) — must stay in the browser`
      : sensitive.length ? `reads ${sensitive.length} sensitive column(s) — local by default` : "no server knowledge needed";
    return out(EXECUTION.LOCAL, [why]);
  }

  // Needs server knowledge. Walk the conditions in order of strictness.
  const reasons = [];
  const fallback = () => (ctx.snapshotAvailable && spec.localFallback === "snapshot");

  if (!ctx.consent) {
    reasons.push("user has not consented to remote analysis");
    return fallback()
      ? out(EXECUTION.HYBRID, [...reasons, "using cached public benchmarks locally; nothing leaves"])
      : out(EXECUTION.BLOCK, [...reasons, "no cached benchmarks available"]);
  }

  if (!ctx.transform || ctx.transform.status !== "ok") {
    reasons.push(ctx.transform?.report?.reason || "minimized payload could not be built");
    return fallback()
      ? out(EXECUTION.HYBRID, [...reasons, "group too small to share; compared locally against cached benchmarks"])
      : out(EXECUTION.LOCAL, [...reasons, "kept local; no comparison available"]);
  }

  if (ctx.transform.report?.suppressed?.length) {
    reasons.push(`${ctx.transform.report.suppressed.length} small category group(s) merged or dropped before sending`);
  }

  if (ctx.guard && !ctx.guard.ok) {
    return out(EXECUTION.BLOCK, [
      ...reasons,
      `payload guard: ${ctx.guard.violations.map((v) => `${v.path} ${v.rule}`).join("; ")}`,
    ]);
  }

  const slow = ctx.latencyMs != null && ctx.latencyMs > (ctx.slowThresholdMs ?? 4000);
  if (ctx.online === false || slow) {
    reasons.push(ctx.online === false ? "device is offline" : `network slow (${ctx.latencyMs} ms)`);
    return fallback()
      ? out(EXECUTION.HYBRID, [...reasons, "approximate result from cached benchmarks now"], EXECUTION.QUEUE)
      : out(EXECUTION.QUEUE, [...reasons, "minimized payload saved to outbox"]);
  }

  reasons.push("only whole-percent shares and bands leave the browser", "server holds benchmarks the browser does not");
  return out(EXECUTION.REMOTE, reasons);
}

function summarize(ctx) {
  return {
    sensitiveColumns: (ctx.classifications || []).filter((c) => c.level !== "SAFE").length,
    online: ctx.online ?? null,
    latencyMs: ctx.latencyMs ?? null,
    consent: !!ctx.consent,
    snapshot: !!ctx.snapshotAvailable,
    payloadStatus: ctx.transform?.status ?? null,
    guardOk: ctx.guard ? ctx.guard.ok : null,
  };
}

/** Plan the whole pipeline at once, for the execution timeline UI. */
export function planPipeline(ctx) {
  return [
    "parse_csv", "classify_fields", "categorize_transactions", "compute_aggregates",
    "benchmark_compare", "rehydrate_insights",
  ].map((op) => decide(op, ctx));
}
