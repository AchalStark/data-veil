// Last check before anything leaves the browser.
// 1) shape: mirrors backend/app/schemas.py exactly (allowlist)
// 2) content: scans every key AND value for sensitive patterns
// The server enforces the same shape again; this guard is defence in depth.

import { CATEGORIES, INCOME_BANDS, TXN_COUNT_BANDS } from "./categories.js";
import { scanText } from "./classifier.js";

const TOP_KEYS = ["request_id", "schema_version", "operation", "consent", "data"];
const DATA_KEYS = ["period", "income_band", "city_tier", "txn_count_band", "category_shares"];
const INCOME = ["unknown", ...INCOME_BANDS.map((b) => b.label)];
const TXN = ["unknown", ...TXN_COUNT_BANDS.map((b) => b.label)];
const TIERS = ["tier1", "tier2", "tier3", "unknown"];
const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;

function sameKeys(obj, allowed) {
  const keys = Object.keys(obj || {});
  return {
    extra: keys.filter((k) => !allowed.includes(k)),
    missing: allowed.filter((k) => !keys.includes(k)),
  };
}

function* walk(value, path = "") {
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      const p = path ? `${path}.${k}` : k;
      yield { path: p, kind: "key", value: k };
      yield* walk(v, p);
    }
  } else {
    yield { path, kind: "value", value };
  }
}

/** Returns { ok, violations: [{path, rule, detail}] }. */
export function inspectPayload(payload) {
  const v = [];
  const add = (path, rule, detail) => v.push({ path, rule, detail });

  // Shape
  const top = sameKeys(payload, TOP_KEYS);
  top.extra.forEach((k) => add(k, "unexpected_field", "not in allowlist"));
  top.missing.forEach((k) => add(k, "missing_field", "required"));
  if (!UUID4.test(payload?.request_id ?? "")) add("request_id", "format", "must be UUID4");
  if (payload?.schema_version !== "2.0") add("schema_version", "format", "must be 2.0");
  if (payload?.operation !== "benchmark_compare") add("operation", "not_allowed", "unknown operation");
  if (payload?.consent !== true) add("consent", "consent_required", "user has not consented");

  const d = payload?.data || {};
  const dk = sameKeys(d, DATA_KEYS);
  dk.extra.forEach((k) => add(`data.${k}`, "unexpected_field", "not in allowlist"));
  dk.missing.forEach((k) => add(`data.${k}`, "missing_field", "required"));
  if (!PERIOD.test(d.period ?? "")) add("data.period", "format", "must be YYYY-MM");
  if (!INCOME.includes(d.income_band)) add("data.income_band", "enum", "not a known band");
  if (!TIERS.includes(d.city_tier)) add("data.city_tier", "enum", "not a known tier");
  if (!TXN.includes(d.txn_count_band)) add("data.txn_count_band", "enum", "not a known band");

  const shares = d.category_shares || {};
  let sum = 0;
  for (const [cat, share] of Object.entries(shares)) {
    if (!CATEGORIES.includes(cat)) add(`data.category_shares.${cat}`, "enum", "category not in fixed list");
    if (!Number.isInteger(share) || share < 0 || share > 100) add(`data.category_shares.${cat}`, "range", "share must be an integer 0-100");
    sum += Number(share) || 0;
  }
  if (Object.keys(shares).length === 0) add("data.category_shares", "missing_field", "empty");
  if (sum < 98 || sum > 102) add("data.category_shares", "sum", `shares sum to ${sum}, expected ~100`);

  // Content: every key and value, wherever it sits.
  for (const item of walk(payload)) {
    if (item.path === "request_id") continue; // UUID already format-checked
    if (typeof item.value === "number" && Math.abs(item.value) >= 1e8) {
      add(item.path, "sensitive_value", "long number (possible account or card number)");
    }
    for (const hit of scanText(item.value)) {
      add(item.path || "(root)", "sensitive_value", `${item.kind} looks like ${hit.type}`);
    }
  }

  return { ok: v.length === 0, violations: v };
}

export class PrivacyViolation extends Error {
  constructor(violations) {
    super(`Blocked: ${violations.map((x) => `${x.path} (${x.rule})`).join(", ")}`);
    this.violations = violations;
  }
}

/**
 * The only function that may send data to the backend.
 * Throws PrivacyViolation before any network activity if the payload fails inspection.
 * Times out after `timeoutMs` so the caller can fall back to the outbox.
 */
export async function guardedPost(url, payload, { timeoutMs = 4000, fetchImpl = fetch } = {}) {
  const result = inspectPayload(payload);
  if (!result.ok) throw new PrivacyViolation(result.violations);
  const body = JSON.stringify(payload);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: ctrl.signal,
    });
    return { res, bytesSent: new TextEncoder().encode(body).length };
  } finally {
    clearTimeout(timer);
  }
}
