import { describe, expect, test } from "vitest";

import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import { createSyntheticRuntime } from "../../src/test-runtime.js";

describe("runtime registry contract", () => {
  test("stores every captured runtime", () => {
    const registry = createRuntimeRegistry();
    const first = createSyntheticRuntime();
    const second = createSyntheticRuntime({ variant: "webpack4" });

    const firstHandle = registry.registerRuntime(first.require);
    const secondHandle = registry.registerRuntime(second.require);

    expect(registry.getAll()).toEqual([firstHandle, secondHandle]);
  });

  test("exposes active runtime", () => {
    const registry = createRuntimeRegistry();
    const first = registry.registerRuntime(createSyntheticRuntime().require);
    const second = registry.registerRuntime(createSyntheticRuntime().require);

    expect(registry.getActive()).toBe(second);
    expect(registry.getActive()).not.toBe(first);
  });

  test("manual runtime registration creates a runtime handle", () => {
    const registry = createRuntimeRegistry();
    const runtime = createSyntheticRuntime({
      modules: {
        alpha: { exports: { ok: true } }
      }
    });

    const handle = registry.registerRuntime(runtime.require, {
      metadata: { captureMethod: "manual", origin: "unit-test" }
    });

    expect(handle.id).toBeTypeOf("string");
    expect(handle.require).toBe(runtime.require);
    expect(handle.factoryMap).toBe(runtime.require.m);
    expect(handle.moduleCache).toBe(runtime.require.c);
    expect(handle.metadata.captureMethod).toBe("manual");
    expect(handle.metadata.origin).toBe("unit-test");
  });

  test("runtime selector can choose by ID", () => {
    const registry = createRuntimeRegistry();
    const first = registry.registerRuntime(createSyntheticRuntime().require);
    const second = registry.registerRuntime(createSyntheticRuntime().require);

    expect(registry.select({ id: first.id })).toBe(first);
    expect(registry.select({ id: second.id })).toBe(second);
  });

  test("runtime selector can choose by predicate", () => {
    const registry = createRuntimeRegistry();
    registry.registerRuntime(createSyntheticRuntime({ variant: "webpack5" }).require, {
      metadata: { label: "main" }
    });
    const worker = registry.registerRuntime(createSyntheticRuntime({ variant: "webpack4" }).require, {
      metadata: { label: "worker" }
    });

    expect(registry.select({ predicate: handle => handle.metadata.label === "worker" })).toBe(worker);
  });

  test("independent runtimes do not share module cache state", () => {
    const registry = createRuntimeRegistry();
    const firstRuntime = createSyntheticRuntime({
      modules: { shared: { exports: { from: "first" } } }
    });
    const secondRuntime = createSyntheticRuntime({
      modules: { shared: { exports: { from: "second" } } }
    });

    const first = registry.registerRuntime(firstRuntime.require);
    const second = registry.registerRuntime(secondRuntime.require);

    first.require("shared");

    expect(first.moduleCache.shared?.exports).toEqual({ from: "first" });
    expect(second.moduleCache.shared).toBeUndefined();
  });

  test("duplicate module IDs across runtimes remain independent by default", () => {
    const registry = createRuntimeRegistry();
    const firstRuntime = createSyntheticRuntime({
      modules: { 7: { exports: { value: "first" } } }
    });
    const secondRuntime = createSyntheticRuntime({
      modules: { 7: { exports: { value: "second" } } }
    });

    const first = registry.registerRuntime(firstRuntime.require);
    const second = registry.registerRuntime(secondRuntime.require);

    expect(first.factoryMap[7]).not.toBe(second.factoryMap[7]);
    expect(first.require(7)).toEqual({ value: "first" });
    expect(second.require(7)).toEqual({ value: "second" });
  });

  test("cross-runtime synchronization is opt-in only", () => {
    const registry = createRuntimeRegistry();
    const firstRuntime = createSyntheticRuntime();
    const secondRuntime = createSyntheticRuntime();

    const first = registry.registerRuntime(firstRuntime.require);
    const second = registry.registerRuntime(secondRuntime.require);

    firstRuntime.registerModule("late", { exports: { visible: "first" } });

    expect(first.factoryMap.late).toBeTypeOf("function");
    expect(second.factoryMap.late).toBeUndefined();
  });

  test("runtime handle records registration order", () => {
    const registry = createRuntimeRegistry();

    const first = registry.registerRuntime(createSyntheticRuntime().require);
    const second = registry.registerRuntime(createSyntheticRuntime().require);
    const third = registry.registerRuntime(createSyntheticRuntime().require);

    expect(first.registrationOrder).toBe(0);
    expect(second.registrationOrder).toBe(1);
    expect(third.registrationOrder).toBe(2);
  });

  test("runtime handle records disposal state", () => {
    const registry = createRuntimeRegistry();
    const handle = registry.registerRuntime(createSyntheticRuntime().require);

    expect(handle.disposed).toBe(false);

    registry.disposeRuntime(handle.id);

    expect(handle.disposed).toBe(true);
    expect(registry.select({ id: handle.id })?.disposed).toBe(true);
  });
});
