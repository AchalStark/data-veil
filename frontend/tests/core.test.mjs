// Run: node --test frontend/tests/   (Node 20+; no dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { classifyDataset, scanText, applyOverride } from "../src/services/classifier.js";
import { normalizeRecords, buildLocalAggregates, buildBenchmarkPayload, buildNaivePayload, byteSize, rehydrate, compareWithSnapshot, roundShares } from "../src/services/transformer.js";
import { inspectPayload, guardedPost, PrivacyViolation } from "../src/services/payloadGuard.js";
import { decide, planPipeline, EXECUTION } from "../src/services/policyEngine.js";

// Tiny CSV reader for the test (the app uses PapaParse).
function readCsv(path) {
  const [head, ...lines] = readFileSync(path, "utf8").trim().split(/\r?\n/);
  const cols = head.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
}
const rows = readCsv(new URL("../../sample_data/transactions.csv", import.meta.url));
const classifications = classifyDataset(rows);
const level = (col) => classifications.find((c) => c.column === col).level;
const records = normalizeRecords(rows);
const agg = buildLocalAggregates(records, "2026-11");

test("classifier flags identifiers and keeps unknowns local", () => {
  assert.equal(level("account_number"), "CRITICAL");
  assert.equal(level("email"), "HIGH");
  assert.equal(level("description"), "SENSITIVE");
  assert.equal(level("balance"), "SENSITIVE");
  assert.equal(level("amount"), "CONTEXTUAL");
  assert.equal(level("type"), "SAFE");
  const unknown = classifyDataset([{ ref_code: "X12" }])[0];
  assert.equal(unknown.level, "SENSITIVE");
  assert.equal(applyOverride(classifications.find((c) => c.column === "account_number"), "SAFE").overrideRejected, true);
});

test("scanText finds PII inside longer strings", () => {
  const types = (s) => scanText(s).map((h) => h.type);
  assert.ok(types("pay riya.sharma@example.com now").includes("email"));
  assert.ok(types("PAN ABCDE1234F").includes("pan"));
  assert.ok(types("card 4111 1111 1111 1111").includes("card_number"));
  assert.ok(types("call 9876543210").includes("phone"));
  assert.ok(types("acct 50100234567").includes("account_number"));
  assert.deepEqual(types("food_delivery"), []);
  assert.deepEqual(types("2026-11"), []);
});

test("local aggregates find salary and categories", () => {
  assert.equal(agg.income, 68250);
  assert.ok(agg.byCategory.food_delivery.count >= 13);
  assert.equal(agg.byCategory.rent.count, 1);
});

test("roundShares always sums to 100", () => {
  const s = roundShares({ a: 1, b: 1, c: 1 });
  assert.equal(Object.values(s).reduce((x, y) => x + y, 0), 100);
});

test("payload: small groups suppressed, no rupees, no identifiers", () => {
  const { status, payload, report } = buildBenchmarkPayload(agg, { cityTier: "tier1", consent: true });
  assert.equal(status, "ok");
  const shares = payload.data.category_shares;
  assert.equal(shares.rent, undefined, "single rent payment must not be sent on its own");
  assert.ok(report.suppressed.some((s) => s.category === "rent"));
  assert.equal(Object.values(shares).reduce((a, b) => a + b, 0), 100);
  assert.equal(payload.data.income_band, "50k-75k");
  const text = JSON.stringify(payload);
  for (const leak of ["50100234567", "riya", "SWIGGY", "68250", "22000"]) assert.ok(!text.includes(leak), leak);
  assert.equal(inspectPayload(payload).ok, true, JSON.stringify(inspectPayload(payload).violations));
  // Measured, not claimed:
  const naive = byteSize(buildNaivePayload(records));
  const minimized = byteSize(payload);
  assert.ok(minimized * 20 < naive, `${minimized} vs ${naive}`);
});

test("guard blocks injected identifiers in keys and values", () => {
  const { payload } = buildBenchmarkPayload(agg, { cityTier: "tier1", consent: true });
  const bad1 = structuredClone(payload); bad1.data.account_number = "50100234567";
  const bad2 = structuredClone(payload); bad2.data.category_shares["riya.sharma@example.com"] = 0;
  const bad3 = structuredClone(payload); bad3.data.period = "riya.sharma@example.com";
  const bad4 = structuredClone(payload); bad4.data.category_shares.groceries = 50100234567;
  for (const bad of [bad1, bad2, bad3, bad4]) assert.equal(inspectPayload(bad).ok, false);
});

test("guardedPost never calls fetch for a bad payload", async () => {
  const { payload } = buildBenchmarkPayload(agg, { cityTier: "tier1", consent: true });
  payload.data.email = "riya.sharma@example.com";
  let called = false;
  await assert.rejects(guardedPost("/api/v1/analyze", payload, { fetchImpl: async () => { called = true; } }), PrivacyViolation);
  assert.equal(called, false);
});

test("planner decides from runtime context", () => {
  const transform = buildBenchmarkPayload(agg, { cityTier: "tier1", consent: true });
  const base = { classifications, transform, guard: inspectPayload(transform.payload), online: true, consent: true, snapshotAvailable: true };
  assert.equal(decide("compute_aggregates", base).execution, EXECUTION.LOCAL);
  assert.equal(decide("benchmark_compare", base).execution, EXECUTION.REMOTE);
  const off = decide("benchmark_compare", { ...base, online: false });
  assert.equal(off.execution, EXECUTION.HYBRID); assert.equal(off.followUp, EXECUTION.QUEUE);
  assert.equal(decide("benchmark_compare", { ...base, online: false, snapshotAvailable: false }).execution, EXECUTION.QUEUE);
  assert.equal(decide("benchmark_compare", { ...base, latencyMs: 6000 }).execution, EXECUTION.HYBRID);
  assert.equal(decide("benchmark_compare", { ...base, consent: false }).execution, EXECUTION.HYBRID);
  assert.equal(decide("benchmark_compare", { ...base, guard: { ok: false, violations: [{ path: "data.email", rule: "unexpected_field" }] } }).execution, EXECUTION.BLOCK);
  assert.equal(decide("cloud_backup_raw", base).execution, EXECUTION.BLOCK);
  assert.equal(decide("not_registered", base).execution, EXECUTION.BLOCK);
  assert.equal(planPipeline(base).length, 6);
});

test("rehydration and offline snapshot give the same shape", () => {
  const { payload } = buildBenchmarkPayload(agg, { cityTier: "tier1", consent: true });
  const snapshot = {
    version: "test", medians: { tier1: { food_delivery: 6, groceries: 16, shopping: 10, transport: 8, utilities: 7, emi: 5 }, unknown: {} },
    rule_ids: { food_delivery: "R07" }, rules: { R07: "cook more" },
  };
  const approx = compareWithSnapshot(payload, snapshot);
  assert.equal(approx.approximate, true);
  const fd = rehydrate(approx, agg).find((c) => c.category === "food_delivery");
  assert.equal(fd.flag, "high");
  assert.ok(fd.topMerchants.some((m) => /SWIGGY|ZOMATO/.test(m.name)), "merchant names come from local data");
  assert.ok(fd.potentialMonthlySaving > 0);
});
