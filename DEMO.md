# 5-minute demo script

Proves three things: raw data never leaves, the server still adds value, and the app survives an attack and a dropped
connection.

**Before you start:** open `<render-url>/api/v1/health` to wake the backend. Open the app, open DevTools → Network
(filter `Fetch/XHR`), clear it. Have a terminal ready with the curl command below.

| Time | Do | Say |
|---|---|---|
| 0:00 | Open `sample_data/transactions.csv` | "A real statement has account numbers, emails, every merchant." |
| 0:40 | **Use sample statement** → Field map | "This ran in a Web Worker in your browser. The network tab is still empty." `account_number` CRITICAL, `email` HIGH. |
| 1:20 | Payload inspector, left card | "A normal app uploads all of this: 19,901 bytes." |
| 1:50 | Tick consent → Execution timeline, then inspector right card | Each step and its reason. "We send 315 bytes: shares and bands. Rent had 1 payment, so it was merged away." |
| 2:40 | **Compare with similar households** → Insights | "Food delivery is 13% vs 6% for similar households. Zomato and Swiggy names come from your browser; the server never saw them." |
| 3:20 | Inspector → **Inject account number into payload**, then **Back up raw CSV to cloud** | Both BLOCK, no request in the Network tab. Then run the curl below: "Even if the browser were bypassed, the server returns 422 and doesn't echo the number." |
| 4:00 | Tick **Simulate offline** → Compare | Approximate result from the cached snapshot, status shows 1 queued. Untick: the outbox flushes and the exact server answer replaces it. Bonus: DevTools → Network → Offline, then reload — the app still opens from its cached shell. |
| 4:40 | Audit log | Every event with the bytes sent. Close on the limits slide. |

```bash
curl -i -X POST <render-url>/api/v1/analyze -H "Content-Type: application/json" -d '{"request_id":"9b2f6c1e-3d4a-4b5c-8d6e-7f8091a2b3c4","schema_version":"2.0","operation":"benchmark_compare","consent":true,"data":{"period":"2026-11","income_band":"50k-75k","city_tier":"tier1","txn_count_band":"50-100","category_shares":{"groceries":60,"food_delivery":40},"account_number":"50100234567"}}'
```

**Rehearse twice.** Before the second run, clear site data (DevTools → Application → Clear storage) so the outbox starts
empty. Optional: save a HAR of a full run and search it for `50100234567` and `SWIGGY` (0 hits expected).
