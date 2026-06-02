import { describe, expect, test } from "vitest";

import { installCapture } from "../../src/capture.js";
import { loadChunkEntry, loadChunks } from "../../src/chunk-loading.js";
import { observeRuntimeFactories } from "../../src/observation.js";
import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import { find } from "../../src/search.js";
import { createSyntheticRuntime } from "../../src/test-runtime.js";
import { waitFor } from "../../src/wait-for.js";

describe("diagnostics contract", () => {
  test("emits runtime candidate rejected", () => {
    const diagnostics: unknown[] = [];
    const runtime = function runtime() {};
    const controller = installCapture({ diagnostics, registry: createRuntimeRegistry() });

    runtime.m = {};
    controller.dispose();

    expect(diagnostics).toContainEqual({
      event: "runtime candidate rejected",
      method: "runtime-property",
      reason: "empty factory map not allowed",
      severity: "warn"
    });
  });

  test("emits runtime registered", () => {
    const diagnostics: unknown[] = [];
    const runtime = createSyntheticRuntime({
      modules: { alpha: { exports: { alpha: true } } }
    });
    const controller = installCapture({ diagnostics, registry: createRuntimeRegistry() });

    const require = runtime.require;
    delete (require as Partial<typeof require>).m;
    require.m = runtime.require.m = { alpha: () => undefined };
    controller.dispose();

    expect(diagnostics).toContainEqual({
      event: "runtime registered",
      method: "runtime-property",
      runtimeId: "runtime-0",
      severity: "info"
    });
  });

  test("emits factory registered", () => {
    const { diagnostics, handle } = createDiagnosticsFixture();

    observeRuntimeFactories(handle, { diagnostics });

    expect(diagnostics).toContainEqual({
      event: "factory registered",
      moduleId: "alpha",
      runtimeId: handle.id,
      severity: "info"
    });
  });

  test("emits factory wrapped", () => {
    const { diagnostics, handle } = createDiagnosticsFixture();

    observeRuntimeFactories(handle, { diagnostics });

    expect(diagnostics).toContainEqual({
      event: "factory wrapped",
      moduleId: "alpha",
      runtimeId: handle.id,
      severity: "info"
    });
  });

  test("emits module executed", () => {
    const { diagnostics, handle } = createDiagnosticsFixture();
    observeRuntimeFactories(handle, { diagnostics });

    handle.require("alpha");

    expect(diagnostics).toContainEqual({
      event: "module executed",
      moduleId: "alpha",
      runtimeId: handle.id,
      severity: "info"
    });
  });

  test("emits unsafe export ignored", () => {
    const { diagnostics, handle } = createDiagnosticsFixture({
      exports: { unsafe: new Uint8Array([1]) }
    });
    observeRuntimeFactories(handle, { diagnostics });

    handle.require("alpha");

    expect(diagnostics).toContainEqual({
      event: "unsafe export ignored",
      exportKey: "unsafe",
      moduleId: "alpha",
      reason: "unsafe export value",
      runtimeId: handle.id,
      severity: "warn"
    });
  });

  test("emits search miss", () => {
    const { diagnostics, handle } = createDiagnosticsFixture();

    find(handle, () => false, { diagnostics });

    expect(diagnostics).toContainEqual({
      event: "search miss",
      method: "find",
      runtimeId: handle.id,
      severity: "warn"
    });
  });

  test("emits wait subscription registered", () => {
    const { diagnostics, handle } = createDiagnosticsFixture();

    void waitFor(handle, "ready", { diagnostics, timeoutMs: 1 }).catch(() => undefined);

    expect(diagnostics).toContainEqual({
      event: "wait subscription registered",
      runtimeId: handle.id,
      severity: "info"
    });
  });

  test("emits wait subscription fired", async () => {
    const { diagnostics, handle, runtime } = createDiagnosticsFixture();
    const promise = waitFor(handle, "ready", { diagnostics });

    runtime.registerModule("later", { exports: { ready: true } });
    handle.require("later");

    await promise;
    expect(diagnostics).toContainEqual({
      event: "wait subscription fired",
      moduleId: "later",
      runtimeId: handle.id,
      severity: "info"
    });
  });

  test("emits listener error", () => {
    const { diagnostics, handle } = createDiagnosticsFixture();
    observeRuntimeFactories(handle, {
      diagnostics,
      onModule() {
        throw new Error("listener failed");
      }
    });

    handle.require("alpha");

    expect(diagnostics).toContainEqual({
      event: "module listener error",
      moduleId: "alpha",
      reason: "listener failed",
      runtimeId: handle.id,
      severity: "warn"
    });
  });

  test("emits factory execution error", () => {
    const { diagnostics, handle } = createDiagnosticsFixture({
      factoryError: new Error("factory failed")
    });
    observeRuntimeFactories(handle, { diagnostics });

    expect(() => handle.require("alpha")).toThrow("factory failed");
    expect(diagnostics).toContainEqual({
      event: "factory execution error",
      moduleId: "alpha",
      reason: "factory failed",
      runtimeId: handle.id,
      severity: "warn"
    });
  });

  test("emits chunk ensure started", async () => {
    const { diagnostics, handle, releaseChunk } = createChunkDiagnosticsFixture();
    const loading = loadChunks(handle, ["alpha"], { diagnostics });

    releaseChunk("alpha");
    await loading;

    expect(diagnostics).toContainEqual({
      event: "chunk ensure started",
      chunkId: "alpha",
      reason: "started",
      runtimeId: handle.id,
      severity: "info"
    });
  });

  test("emits chunk ensure failed", async () => {
    const { diagnostics, handle, rejectChunk } = createChunkDiagnosticsFixture();
    const loading = loadChunks(handle, ["broken"], { diagnostics });

    rejectChunk("broken", new Error("chunk failed"));

    await expect(loading).rejects.toThrow("chunk failed");
    expect(diagnostics).toContainEqual({
      event: "chunk ensure failed",
      chunkId: "broken",
      reason: "chunk failed",
      runtimeId: handle.id,
      severity: "error"
    });
  });

  test("emits chunk entry missing", async () => {
    const { diagnostics, handle, releaseChunk } = createChunkDiagnosticsFixture();
    const loading = loadChunkEntry(handle, ["entry"], "missing", { diagnostics });

    releaseChunk("entry");

    await expect(loading).rejects.toThrow("Chunk entry module not found: missing");
    expect(diagnostics).toContainEqual({
      event: "chunk entry missing",
      moduleId: "missing",
      reason: "entry factory missing",
      runtimeId: handle.id,
      severity: "error"
    });
  });

  test("diagnostic events include name and severity", () => {
    const { diagnostics, handle } = createDiagnosticsFixture();

    find(handle, () => false, { diagnostics });

    expect(diagnostics.every(diagnostic => hasKey(diagnostic, "event") && hasKey(diagnostic, "severity"))).toBe(true);
  });

  test("diagnostic events include runtime ID when available", () => {
    const { diagnostics, handle } = createDiagnosticsFixture();

    find(handle, () => false, { diagnostics });

    expect(diagnostics).toContainEqual(expect.objectContaining({ runtimeId: handle.id }));
  });

  test("diagnostic events include module ID when available", () => {
    const { diagnostics, handle } = createDiagnosticsFixture();
    observeRuntimeFactories(handle, { diagnostics });

    handle.require("alpha");

    expect(diagnostics).toContainEqual(expect.objectContaining({ moduleId: "alpha" }));
  });

  test("diagnostic events include reason code", () => {
    const diagnostics: unknown[] = [];
    const runtime = function runtime() {};
    const controller = installCapture({ diagnostics, registry: createRuntimeRegistry() });

    runtime.m = {};
    controller.dispose();

    expect(diagnostics).toContainEqual(expect.objectContaining({ reason: "empty factory map not allowed" }));
  });
});

function createDiagnosticsFixture(options: {
  exports?: unknown;
  factoryError?: Error;
} = {}) {
  const diagnostics: any[] = [];
  const runtime = createSyntheticRuntime({
    modules: {
      alpha: {
        ...(options.factoryError != null ? { factoryError: options.factoryError } : {}),
        exports: options.exports ?? { alpha: true }
      }
    }
  });
  const handle = createRuntimeRegistry().registerRuntime(runtime.require);

  return { diagnostics, handle, runtime };
}

function createChunkDiagnosticsFixture() {
  const diagnostics: any[] = [];
  const pending = new Map<PropertyKey, {
    reject: (error: Error) => void;
    resolve: () => void;
  }>();
  const runtime = createSyntheticRuntime();
  runtime.require.e = chunkId => new Promise((resolve, reject) => {
    pending.set(chunkId, {
      reject,
      resolve: () => resolve([])
    });
  });
  const handle = createRuntimeRegistry().registerRuntime(runtime.require);

  return {
    diagnostics,
    handle,
    rejectChunk(chunkId: PropertyKey, error: Error) {
      pending.get(chunkId)?.reject(error);
    },
    releaseChunk(chunkId: PropertyKey) {
      pending.get(chunkId)?.resolve();
    }
  };
}

function hasKey(value: unknown, key: PropertyKey) {
  return typeof value === "object" && value !== null && key in value;
}
