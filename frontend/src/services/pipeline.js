/** Runs parse + classify + aggregate in a Web Worker. Resolves with the worker's result. */
export function runPipeline(text) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../workers/pipeline.worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => { worker.terminate(); data.ok ? resolve(data) : reject(new Error(data.error)); };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || "worker failed")); };
    worker.postMessage(text);
  });
}
