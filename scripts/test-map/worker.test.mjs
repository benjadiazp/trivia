import assert from "node:assert/strict";
import test from "node:test";
import { blobWorker } from "../../src/app/estudio/mapa/bundledWorker.ts";

// Keep real Blob URLs. The stand-in only controls when the worker answers.
class TestWorker extends EventTarget {
  constructor(url) {
    super();
    this.url = url;
  }
  terminate() {
    this.stopped = true;
  }
}

function useWorker(t, implementation) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "Worker", original);
    else delete globalThis.Worker;
  });
  globalThis.Worker = implementation;
}

for (const event of ["message", "error", "terminate"]) {
  test(`a worker releases its script on ${event}`, async (t) => {
    useWorker(t, TestWorker);
    const worker = blobWorker("self.started = true");
    assert.equal(await (await fetch(worker.url)).text(), "self.started = true");
    if (event === "terminate") worker.terminate();
    else worker.dispatchEvent(new Event(event));
    await assert.rejects(fetch(worker.url), TypeError);
    worker.terminate();
    assert.ok(worker.stopped);
  });
}

test("a failed constructor releases the script and preserves the error", async (t) => {
  let url;
  useWorker(t, class {
    constructor(script) {
      url = script;
      throw new Error("blocked");
    }
  });
  assert.throws(() => blobWorker(""), /blocked/);
  assert.match(url, /^blob:/);
  await assert.rejects(fetch(url), TypeError);
});
