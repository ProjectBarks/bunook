import { describe, expect, test, vi } from "vitest";

import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import { createSyntheticRuntime } from "../../src/test-runtime.js";
import { waitFor } from "../../src/wait-for.js";

describe("waitFor contract", () => {
  test("normalizes string property input", async () => {
    const { handle } = createWaitFixture({ executeReady: true });

    await expect(waitFor(handle, "ready")).resolves.toEqual({
      moduleId: "ready",
      value: { ready: true, send: expect.any(Function) }
    });
  });

  test("normalizes property list input", async () => {
    const { handle } = createWaitFixture({ executeReady: true });

    await expect(waitFor(handle, ["ready", "send"])).resolves.toEqual({
      moduleId: "ready",
      value: { ready: true, send: expect.any(Function) }
    });
  });

  test("accepts predicate input", async () => {
    const { handle } = createWaitFixture({ executeReady: true });

    await expect(waitFor(handle, candidate => candidate?.ready === true)).resolves.toEqual({
      moduleId: "ready",
      value: { ready: true, send: expect.any(Function) }
    });
  });

  test("fires immediately when loaded cache already matches", async () => {
    const { handle } = createWaitFixture({ executeReady: true });
    const callback = vi.fn();

    await waitFor(handle, "ready", { callback });

    expect(callback).toHaveBeenCalledWith({ moduleId: "ready", value: expect.objectContaining({ ready: true }) });
  });

  test("fires later when matching module executes", async () => {
    const { handle } = createWaitFixture();
    const promise = waitFor(handle, "late");

    handle.require("late");

    await expect(promise).resolves.toEqual({
      moduleId: "late",
      value: { late: true }
    });
  });

  test("checks top-level export before nested exports", async () => {
    const { handle } = createWaitFixture({ executeNested: true });

    await expect(waitFor(handle, candidate => candidate?.marker === "same")).resolves.toEqual({
      moduleId: "nested",
      value: { marker: "same", child: { marker: "same" } }
    });
  });

  test("removes one-shot subscription after firing", async () => {
    const { handle } = createWaitFixture();
    const callback = vi.fn();
    const promise = waitFor(handle, "late", { callback });

    handle.require("late");
    await promise;
    handle.require("lateAgain");

    expect(callback).toHaveBeenCalledTimes(1);
  });

  test("supports timeout", async () => {
    const { handle } = createWaitFixture();

    await expect(waitFor(handle, "missing", { timeoutMs: 1 })).rejects.toThrow("Bunook waitFor timed out");
  });

  test("supports abort signal", async () => {
    const { handle } = createWaitFixture();
    const controller = new AbortController();
    const promise = waitFor(handle, "missing", { signal: controller.signal });

    controller.abort();

    await expect(promise).rejects.toThrow("Bunook waitFor aborted");
  });

  test("predicate errors are reported and do not break module execution", async () => {
    const { diagnostics, handle } = createWaitFixture();
    const promise = waitFor(
      handle,
      () => {
        throw new Error("predicate failed");
      },
      { diagnostics, timeoutMs: 1 }
    );

    expect(handle.require("late")).toEqual({ late: true });
    await expect(promise).rejects.toThrow("Bunook waitFor timed out");
    expect(diagnostics).toContainEqual({
      event: "waitFor predicate error",
      moduleId: "late",
      runtimeId: handle.id,
      severity: "warn",
      reason: "predicate failed"
    });
  });

  test("callback errors are reported and do not break module execution", async () => {
    const { diagnostics, handle } = createWaitFixture();
    const promise = waitFor(handle, "late", {
      diagnostics,
      callback() {
        throw new Error("callback failed");
      }
    });

    expect(handle.require("late")).toEqual({ late: true });
    await expect(promise).resolves.toEqual({ moduleId: "late", value: { late: true } });
    expect(diagnostics).toContainEqual({
      event: "waitFor callback error",
      moduleId: "late",
      runtimeId: handle.id,
      severity: "warn",
      reason: "callback failed"
    });
  });

  test("promise mode resolves with match and module ID", async () => {
    const { handle } = createWaitFixture();
    const promise = waitFor(handle, "late");

    handle.require("late");

    await expect(promise).resolves.toEqual({ moduleId: "late", value: { late: true } });
  });

  test("persistent mode continues after first match", async () => {
    const { handle } = createWaitFixture();
    const callback = vi.fn();

    waitFor(handle, "late", { callback, persistent: true });
    handle.require("late");
    handle.require("lateAgain");

    expect(callback).toHaveBeenCalledTimes(2);
  });
});

function createWaitFixture(options: { executeNested?: boolean; executeReady?: boolean } = {}) {
  const runtime = createSyntheticRuntime({
    modules: {
      ready: {
        exports: { ready: true, send: () => undefined }
      },
      late: {
        exports: { late: true }
      },
      lateAgain: {
        exports: { late: true, second: true }
      },
      nested: {
        exports: { marker: "same", child: { marker: "same" } }
      }
    }
  });
  const registry = createRuntimeRegistry();
  const handle = registry.registerRuntime(runtime.require);
  const diagnostics: Array<Record<string, unknown>> = [];

  if (options.executeReady) {
    runtime.require("ready");
  }

  if (options.executeNested) {
    runtime.require("nested");
  }

  return { diagnostics, handle, runtime };
}
