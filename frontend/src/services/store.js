// IndexedDB: cached public benchmark snapshot + outbox of minimized payloads (never raw data).
import { openDB } from "idb";

const db = openDB("dataveil", 1, {
  upgrade(d) {
    d.createObjectStore("benchmarks");
    d.createObjectStore("pending_requests", { keyPath: "request_id" });
  },
});

export const getSnapshot = async () => (await db).get("benchmarks", "snapshot");
export const saveSnapshot = async (snap) => (await db).put("benchmarks", snap, "snapshot");
export const queuePayload = async (payload) => (await db).put("pending_requests", payload);
export const pendingPayloads = async () => (await db).getAll("pending_requests");
export const removePayload = async (id) => (await db).delete("pending_requests", id);
