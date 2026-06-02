import { describe, expect, test, vi } from "vitest";

import {
  type ChunkLoadingDiagnostic,
  loadChunkEntry,
  loadChunks,
  loadSourceDerivedChunkEntry
} from "../../src/chunk-loading.js";
import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import { createSyntheticRuntime } from "../../src/test-runtime.js";

describe("explicit chunk loading contract", () => {
  test("calls ensure for each chunk ID", async () => {
    const { handle, ensureCalls, releaseChunk } = createChunkFixture();
    const loading = loadChunks(handle, ["alpha", "beta"]);

    releaseChunk("alpha");
    releaseChunk("beta");
    await loading;

    expect(ensureCalls).toEqual(["alpha", "beta"]);
  });

  test("waits for every ensure promise", async () => {
    const { handle, releaseChunk, runtime } = createChunkFixture();
    const loading = loadChunks(handle, ["alpha", "beta"]);

    runtime.registerModule("afterFirst", { exports: { ready: true } });
    releaseChunk("alpha");
    await Promise.resolve();

    expect(runtime.require.m.afterSecond).toBeUndefined();

    runtime.registerModule("afterSecond", { exports: { ready: true } });
    releaseChunk("beta");
    await loading;

    expect(runtime.require.m.afterSecond).toBeTypeOf("function");
  });

  test("reports ensure failure", async () => {
    const { diagnostics, handle, rejectChunk } = createChunkFixture();
    const loading = loadChunks(handle, ["broken"], { diagnostics });

    rejectChunk("broken", new Error("chunk failed"));

    await expect(loading).rejects.toThrow("chunk failed");
    expect(diagnostics).toContainEqual({
      event: "chunk ensure failed",
      chunkId: "broken",
      runtimeId: handle.id,
      severity: "error",
      reason: "chunk failed"
    });
  });

  test("verifies entry factory exists after chunks load", async () => {
    const { handle, releaseChunk, runtime } = createChunkFixture();
    const loading = loadChunkEntry(handle, ["entryChunk"], "entry");

    runtime.registerModule("entry", { exports: { ok: true } });
    releaseChunk("entryChunk");

    await expect(loading).resolves.toEqual({
      chunkIds: ["entryChunk"],
      entryModuleId: "entry",
      exports: { ok: true },
      runtimeId: handle.id
    });
  });

  test("executes entry module after chunks load", async () => {
    const { handle, releaseChunk, runtime } = createChunkFixture();
    const entryFactory = vi.fn(module => {
      module.exports = { executed: true };
    });
    const loading = loadChunkEntry(handle, ["entryChunk"], "entry");

    runtime.registerModule("entry", { customFactory: entryFactory });
    expect(entryFactory).not.toHaveBeenCalled();

    releaseChunk("entryChunk");
    const result = await loading;

    expect(result.exports).toEqual({ executed: true });
    expect(entryFactory).toHaveBeenCalledTimes(1);
    expect(runtime.require.c.entry?.loaded).toBe(true);
  });

  test("reports missing entry", async () => {
    const { diagnostics, handle, releaseChunk } = createChunkFixture();
    const loading = loadChunkEntry(handle, ["entryChunk"], "missing", { diagnostics });

    releaseChunk("entryChunk");

    await expect(loading).rejects.toThrow("Chunk entry module not found: missing");
    expect(diagnostics).toContainEqual({
      event: "chunk entry missing",
      moduleId: "missing",
      runtimeId: handle.id,
      severity: "error",
      reason: "entry factory missing"
    });
  });

  test("handles string chunk IDs", async () => {
    const { handle, releaseChunk } = createChunkFixture();
    const loading = loadChunks(handle, ["string-id"]);

    releaseChunk("string-id");

    await expect(loading).resolves.toEqual({
      chunkIds: ["string-id"],
      runtimeId: handle.id
    });
  });

  test("handles numeric chunk IDs", async () => {
    const { handle, releaseChunk } = createChunkFixture();
    const loading = loadChunks(handle, [42]);

    releaseChunk(42);

    await expect(loading).resolves.toEqual({
      chunkIds: [42],
      runtimeId: handle.id
    });
  });

  test("rejects runtime without chunk ensure function", async () => {
    const runtime = createSyntheticRuntime({ chunkLoader: false });
    const handle = createRuntimeRegistry().registerRuntime(runtime.require);

    await expect(loadChunks(handle, ["missingLoader"])).rejects.toThrow(
      "Runtime does not expose a chunk ensure function"
    );
  });

  test("supports timeout", async () => {
    const { diagnostics, handle } = createChunkFixture();

    await expect(
      loadChunks(handle, ["slow"], { diagnostics, timeoutMs: 5 })
    ).rejects.toThrow("Chunk loading timed out");
    expect(diagnostics).toContainEqual({
      event: "chunk ensure timeout",
      chunkId: "slow",
      runtimeId: handle.id,
      severity: "error",
      reason: "timeout"
    });
  });

  test("supports abort signal", async () => {
    const { diagnostics, handle } = createChunkFixture();
    const controller = new AbortController();
    const loading = loadChunks(handle, ["abortable"], {
      diagnostics,
      signal: controller.signal
    });

    controller.abort();

    await expect(loading).rejects.toThrow("Chunk loading aborted");
    expect(diagnostics).toContainEqual({
      event: "chunk ensure aborted",
      chunkId: "abortable",
      runtimeId: handle.id,
      severity: "error",
      reason: "aborted"
    });
  });
});

describe("source-derived chunk loading contract", () => {
  test("finds a factory by caller-provided source matcher", async () => {
    const { handle, releaseChunk, runtime } = createChunkFixture();
    runtime.registerModule("caller", {
      factorySource: "function caller(){return load('chunk-a','entry-a')}"
    });
    runtime.registerModule("entry-a", { exports: { source: true } });

    const loading = loadSourceDerivedChunkEntry(handle, {
      sourceMatcher: "load('chunk-a'",
      chunkPattern: /load\('([^']+)'/,
      entryPattern: /,\s*'([^']+)'\)/
    });
    releaseChunk("chunk-a");

    await expect(loading).resolves.toMatchObject({
      chunkIds: ["chunk-a"],
      entryModuleId: "entry-a",
      exports: { source: true },
      sourceModuleId: "caller"
    });
  });

  test("uses caller-provided pattern to derive chunk IDs", async () => {
    const { handle, releaseChunk, runtime } = createChunkFixture();
    runtime.registerModule("caller", {
      factorySource: "chunks:[one,two];entry:entry"
    });
    runtime.registerModule("entry", { exports: { ok: true } });

    const loading = loadSourceDerivedChunkEntry(handle, {
      sourceMatcher: "chunks:",
      chunkPattern: /chunks:\[([^\]]+)\]/,
      entryPattern: /entry:(\w+)/,
      parseChunkIds: match => match[1]?.split(",") ?? []
    });
    releaseChunk("one");
    releaseChunk("two");

    await expect(loading).resolves.toMatchObject({
      chunkIds: ["one", "two"],
      entryModuleId: "entry"
    });
  });

  test("uses caller-provided pattern to derive entry module ID", async () => {
    const { handle, releaseChunk, runtime } = createChunkFixture();
    runtime.registerModule("caller", {
      factorySource: "ensure(7).then(require.bind(require, 9))"
    });
    runtime.registerModule(9, { exports: { numericEntry: true } });

    const loading = loadSourceDerivedChunkEntry(handle, {
      sourceMatcher: /ensure\(7\)/,
      chunkPattern: /ensure\((\d+)\)/,
      entryPattern: /,\s*(\d+)\)/
    });
    releaseChunk("7");

    await expect(loading).resolves.toMatchObject({
      chunkIds: ["7"],
      entryModuleId: "9",
      exports: { numericEntry: true }
    });
  });

  test("reports unmatched source-derived chunk pattern", async () => {
    const { diagnostics, handle, runtime } = createChunkFixture();
    runtime.registerModule("caller", {
      factorySource: "function caller(){return nothingUseful()}"
    });

    await expect(
      loadSourceDerivedChunkEntry(handle, {
        diagnostics,
        sourceMatcher: "nothingUseful",
        chunkPattern: /missingChunk\(([^)]+)\)/,
        entryPattern: /missingEntry\(([^)]+)\)/
      })
    ).rejects.toThrow("Source-derived chunk pattern did not match");
    expect(diagnostics).toContainEqual({
      event: "source chunk pattern unmatched",
      moduleId: "caller",
      runtimeId: handle.id,
      severity: "error",
      reason: "chunk pattern unmatched"
    });
  });
});

function createChunkFixture() {
  const diagnostics: ChunkLoadingDiagnostic[] = [];
  const pending = new Map<
    PropertyKey,
    { reject: (error: Error) => void; resolve: () => void }
  >();
  const ensureCalls: PropertyKey[] = [];
  const runtime = createSyntheticRuntime();
  runtime.require.e = chunkId => {
    ensureCalls.push(chunkId);
    return new Promise((resolve, reject) => {
      pending.set(chunkId, {
        reject,
        resolve: () => resolve([])
      });
    });
  };
  const handle = createRuntimeRegistry().registerRuntime(runtime.require);

  return {
    diagnostics,
    ensureCalls,
    handle,
    rejectChunk(chunkId: PropertyKey, error: Error) {
      pending.get(chunkId)?.reject(error);
    },
    releaseChunk(chunkId: PropertyKey) {
      pending.get(chunkId)?.resolve();
    },
    runtime
  };
}
