// Builds the ONLY representation allowed to leave the browser.
// Raw records in -> local aggregates (stay local) -> minimized payload (may leave).

import {
  CATEGORIES, INCOME_BANDS, TXN_COUNT_BANDS, categorize, isSalaryCredit, bandFor,
} from "./categories.js";

export const MIN_GROUP = 5;
export const SCHEMA_VERSION = "2.0";

/**
 * Normalize parsed CSV rows. Unknown columns are carried through untouched
 * (they stay in memory, local only).
 */
export function normalizeRecords(rows) {
  return rows.map((r) => {
    const amount = Math.abs(Number(String(r.amount ?? "").replace(/[,₹\s]/g, "")));
    const type = /^(cr|credit)$/i.test(String(r.type ?? "").trim()) ? "credit" : "debit";
    return { ...r, date: String(r.date ?? "").slice(0, 10), description: r.description ?? "", amount, type };
  }).filter((r) => Number.isFinite(r.amount) && /^\d{4}-\d{2}-\d{2}$/.test(r.date));
}

/** Local-only aggregates for one month. Keeps transaction lists for rehydration. */
export function buildLocalAggregates(records, period) {
  const inPeriod = records.filter((r) => r.date.startsWith(period));
  const byCategory = {};
  let income = 0;
  let salaryCredits = 0;

  for (const r of inPeriod) {
    if (r.type === "credit") {
      if (isSalaryCredit(r)) { income += r.amount; salaryCredits += 1; }
      continue;
    }
    const cat = r.category || categorize(r.description);
    (byCategory[cat] ||= { total: 0, count: 0, txns: [] });
    byCategory[cat].total += r.amount;
    byCategory[cat].count += 1;
    byCategory[cat].txns.push(r);
  }

  const totalSpend = Object.values(byCategory).reduce((s, c) => s + c.total, 0);
  const debitCount = Object.values(byCategory).reduce((s, c) => s + c.count, 0);
  return { period, byCategory, totalSpend, debitCount, income: salaryCredits ? income : null };
}

/** Integer percentages that sum to exactly 100 (largest-remainder method). */
export function roundShares(totals) {
  const entries = Object.entries(totals);
  const sum = entries.reduce((s, [, v]) => s + v, 0);
  if (sum <= 0) return {};
  const raw = entries.map(([k, v]) => [k, (v / sum) * 100]);
  const floored = raw.map(([k, v]) => [k, Math.floor(v), v - Math.floor(v)]);
  let left = 100 - floored.reduce((s, [, f]) => s + f, 0);
  floored.sort((a, b) => b[2] - a[2]);
  for (let i = 0; i < floored.length && left > 0; i++, left--) floored[i][1] += 1;
  return Object.fromEntries(floored.map(([k, f]) => [k, f]).filter(([, f]) => f > 0));
}

/**
 * Turn local aggregates into the remote payload.
 * Returns { status, payload, report }. status is "ok" or "too_small".
 * report lists every transformation so the UI can show it.
 */
export function buildBenchmarkPayload(agg, { cityTier = "unknown", consent = false, minGroup = MIN_GROUP } = {}) {
  const report = { transforms: [], suppressed: [], minGroup };

  // 1. Per-category group-size rule: small categories merge into "other".
  const totals = {};
  const counts = {};
  for (const [cat, c] of Object.entries(agg.byCategory)) {
    const key = CATEGORIES.includes(cat) ? cat : "other";
    const target = c.count >= minGroup ? key : "other";
    if (target !== key) report.suppressed.push({ category: key, count: c.count, action: "merged into other" });
    totals[target] = (totals[target] || 0) + c.total;
    counts[target] = (counts[target] || 0) + c.count;
  }

  // 2. "other" itself must meet the rule, or it is dropped and shares rescale.
  if (totals.other && counts.other < minGroup) {
    report.suppressed.push({ category: "other", count: counts.other, action: "dropped; remaining shares rescaled" });
    delete totals.other;
    delete counts.other;
  }

  const eligibleCount = Object.values(counts).reduce((s, n) => s + n, 0);
  if (eligibleCount < minGroup || Object.keys(totals).length === 0) {
    return { status: "too_small", payload: null, report: { ...report, reason: `only ${eligibleCount} eligible transactions; need ${minGroup}` } };
  }

  // 3. Amounts -> whole-percent shares. No rupee value leaves.
  const category_shares = roundShares(totals);
  report.transforms.push({ field: "category amounts", technique: "aggregation + share + rounding", output: "category_shares (whole %)" });

  // 4. Income -> band. 5. Count -> band. 6. City -> tier (done by caller).
  const income_band = bandFor(agg.income, INCOME_BANDS);
  report.transforms.push({ field: "salary credits", technique: "aggregation + bucketing", output: `income_band = ${income_band}` });
  const txn_count_band = bandFor(eligibleCount, TXN_COUNT_BANDS);
  report.transforms.push({ field: "transaction count", technique: "bucketing", output: `txn_count_band = ${txn_count_band}` });
  report.transforms.push({ field: "city", technique: "generalization", output: `city_tier = ${cityTier}` });

  const payload = {
    request_id: crypto.randomUUID(),
    schema_version: SCHEMA_VERSION,
    operation: "benchmark_compare",
    consent: consent === true,
    data: { period: agg.period, income_band, city_tier: cityTier, txn_count_band, category_shares },
  };
  return { status: "ok", payload, report };
}

/** What a conventional app would send. Built ONLY to measure it; never sent. */
export function buildNaivePayload(records, profile = {}) {
  return { profile, transactions: records };
}

export const byteSize = (obj) => new TextEncoder().encode(JSON.stringify(obj)).length;

/**
 * Rehydration: join server findings back to local transactions.
 * The server only knows categories and shares; names and amounts come from here.
 */
export function rehydrate(serverResult, agg) {
  return serverResult.comparisons.map((c) => {
    const local = agg.byCategory[c.category];
    const txns = local ? local.txns : [];
    const merchants = {};
    for (const t of txns) {
      // Drop reference numbers, keep the first two words ("SWIGGY ORDER 163266" -> "SWIGGY ORDER").
      const name = String(t.description).replace(/\b\d+\b/g, " ").trim().split(/[\s/*-]+/).slice(0, 2).join(" ") || "Unknown";
      merchants[name] = (merchants[name] || 0) + t.amount;
    }
    const topMerchants = Object.entries(merchants).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([name, amount]) => ({ name, amount: Math.round(amount) }));
    const spend = local ? Math.round(local.total) : 0;
    const gapShare = Math.max(0, c.delta) / 100;
    return {
      ...c,
      localSpend: spend,
      localCount: local ? local.count : 0,
      topMerchants,
      // Rupees above the band median, from local totals only.
      potentialMonthlySaving: c.flag === "high" ? Math.round(gapShare * agg.totalSpend) : 0,
      advice: serverResult.rules?.[c.rule_id] ?? null,
    };
  });
}

/**
 * Offline fallback: compare locally against the cached public snapshot.
 * Same output shape as the server, marked approximate.
 */
export function compareWithSnapshot(payload, snapshot) {
  const medians = snapshot.medians[payload.data.city_tier] || snapshot.medians.unknown;
  const comparisons = Object.entries(payload.data.category_shares)
    .filter(([cat]) => cat !== "other" && medians[cat] != null)
    .map(([category, your_share]) => {
      const band_median = medians[category];
      const delta = your_share - band_median;
      const margin = Math.max(3, Math.round(band_median * 0.5));
      const flag = delta >= margin ? "high" : delta <= -margin ? "low" : "typical";
      return { category, your_share, band_median, delta, flag, rule_id: flag === "high" ? snapshot.rule_ids?.[category] ?? null : null };
    });
  return { request_id: payload.request_id, benchmark_version: snapshot.version, comparisons, rules: snapshot.rules || {}, approximate: true };
}
