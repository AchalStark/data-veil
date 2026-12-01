// Raw CSV is only ever handled here and in memory on the main thread; nothing in this file touches the network.
import Papa from "papaparse";
import { classifyDataset } from "../services/classifier.js";
import { normalizeRecords, buildLocalAggregates, buildNaivePayload, byteSize } from "../services/transformer.js";

self.onmessage = ({ data: text }) => {
  try {
    const t0 = performance.now();
    const { data: rows } = Papa.parse(text, { header: true, skipEmptyLines: true });
    const classifications = classifyDataset(rows);
    const records = normalizeRecords(rows);
    if (!records.length) throw new Error("no rows with a valid date (YYYY-MM-DD) and amount");
    // Analyse the latest month in the file.
    const period = records.reduce((p, r) => (r.date.slice(0, 7) > p ? r.date.slice(0, 7) : p), "");
    const agg = buildLocalAggregates(records, period);
    const naive = buildNaivePayload(records);
    self.postMessage({
      ok: true,
      rowCount: rows.length,
      classifications,
      agg,
      naiveBytes: byteSize(naive),
      naivePreview: buildNaivePayload(records.slice(0, 2)),
      ms: Math.round(performance.now() - t0),
    });
  } catch (e) {
    self.postMessage({ ok: false, error: e.message });
  }
};
