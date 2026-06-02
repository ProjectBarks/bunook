import { afterEach, describe, expect, test, vi } from "vitest";

import { installCapture, type CaptureController } from "../../src/capture.js";
import {
  observeRuntimeFactories,
  type ObservationDiagnostic
} from "../../src/observation.js";
import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import {
  createSyntheticRuntime,
  type SyntheticModuleFactory
} from "../../src/test-runtime.js";

const controllers: CaptureController[] = [];

afterEach(() => {
  while (controllers.length > 0) {
    controllers.pop()?.dispose();
  }
});

describe("mutation and safety contract", () => {
  test("global hook disposal does not remove non-Bunook descriptors", () => {
    const original = Object.getOwnPropertyDescriptor(Function.prototype, "m");
    const controller = track(installCapture({ registry: createRuntimeRegistry() }));
    Object.defineProperty(Function.prototype, "m", {
      configurable: true,
      value: "foreign descriptor"
    });

    controller.dispose();

    expect(Object.getOwnPropertyDescriptor(Function.prototype, "m")).toMatchObject({
      value: "foreign descriptor"
    });

    if (original != null) {
      Object.defineProperty(Function.prototype, "m", original);
    } else {
      Reflect.deleteProperty(Function.prototype, "m");
    }
  });

  test("runtime map wrapping preserves normal get behavior", () => {
    const { handle, runtime } = createSafetyFixture();
    const originalFactory = runtime.require.m.alpha;

    observeRuntimeFactories(handle);

    expect(runtime.require.m.alpha).toBeTypeOf("function");
    expect(runtime.require.m.alpha).not.toBe(originalFactory);
  });

  test("runtime map wrapping preserves normal set behavior", () => {
    const { handle, runtime } = createSafetyFixture();

    observeRuntimeFactories(handle);
    runtime.require.m.later = vi.fn();

    expect(runtime.require.m.later).toBeTypeOf("function");
    expect(runtime.require.m.missing).toBeUndefined();
  });

  test("factory wrapping preserves invocation semantics", () => {
    const { handle, runtime } = createSafetyFixture();
    const receiver = { receiver: true };
    const factory = vi.fn(function (this: unknown, module, exports, require) {
      expect(this).toBe(receiver);
      expect(require).toBe(runtime.require);
      module.exports = { ok: true, sameExports: exports };
      return "factory-result";
    });
    runtime.registerModule("semantic", { customFactory: factory });
    observeRuntimeFactories(handle);
    const module = { id: "semantic", exports: {}, loaded: false };

    const result = runtime.require.m.semantic?.call(receiver, module, module.exports, runtime.require);

    expect(result).toBe("factory-result");
    expect(module.exports).toEqual({ ok: true, sameExports: {} });
    expect(factory).toHaveBeenCalledTimes(1);
  });

  test("double wrapping is avoided", () => {
    const { handle, runtime } = createSafetyFixture();
    observeRuntimeFactories(handle);
    const wrapped = runtime.require.m.alpha;

    observeRuntimeFactories(handle);

    expect(runtime.require.m.alpha).toBe(wrapped);
  });

  test("unsafe export mutation is disabled by default", () => {
    const { handle, runtime } = createSafetyFixture({
      moduleExports: { unsafe: new Uint8Array([1]) }
    });
    observeRuntimeFactories(handle);

    runtime.require("alpha");

    expect(Object.prototype.propertyIsEnumerable.call(runtime.require.c.alpha?.exports, "unsafe")).toBe(true);
  });

  test("unsafe export mutation only changes configurable descriptors", () => {
    const { diagnostics, handle, runtime } = createSafetyFixture({
      customFactory(module) {
        Object.defineProperty(module.exports, "unsafe", {
          configurable: true,
          enumerable: true,
          value: new Uint8Array([1])
        });
      }
    });
    observeRuntimeFactories(handle, { diagnostics, unsafeExportMutation: true });

    runtime.require("alpha");

    const exportsAfter = runtime.require.c["alpha"]?.exports;
    expect(Object.prototype.propertyIsEnumerable.call(exportsAfter, "unsafe")).toBe(false);
  });

  test("non-configurable descriptors are skipped", () => {
    const { diagnostics, handle, runtime } = createSafetyFixture({
      customFactory(module) {
        Object.defineProperty(module.exports, "unsafe", {
          configurable: false,
          enumerable: true,
          value: new Uint8Array([1])
        });
      }
    });
    observeRuntimeFactories(handle, { diagnostics, unsafeExportMutation: true });

    runtime.require("alpha");

    const exportsAfter = runtime.require.c["alpha"]?.exports;
    expect(Object.prototype.propertyIsEnumerable.call(exportsAfter, "unsafe")).toBe(true);
  });

  test("throwing getters are reported and skipped", () => {
    const { diagnostics, handle, runtime } = createSafetyFixture({
      moduleExports: {},
      throwingExportGetters: { broken: new Error("getter failed") }
    });
    let candidateCount = 0;
    observeRuntimeFactories(handle, {
      diagnostics,
      onModule(event) {
        candidateCount += event.candidates.length;
      },
      unsafeExportMutation: true
    });

    runtime.require("alpha");

    expect(candidateCount).toBe(1);
    expect(Object.prototype.propertyIsEnumerable.call(runtime.require.c.alpha?.exports, "broken")).toBe(false);
    expect(diagnostics).toContainEqual({
      event: "module export getter error",
      exportKey: "broken",
      moduleId: "alpha",
      reason: "getter failed",
      runtimeId: handle.id,
      severity: "warn"
    });
  });

  test("typed arrays are treated as unsafe candidates", () => {
    const { diagnostics, handle, runtime } = createSafetyFixture({
      moduleExports: { unsafe: new Uint8Array([1]) }
    });
    const modules: unknown[] = [];
    observeRuntimeFactories(handle, {
      diagnostics,
      onModule(event) {
        modules.push(...event.candidates);
      }
    });

    runtime.require("alpha");

    expect(modules).toEqual([runtime.require.c.alpha?.exports]);
    expect(diagnostics).toContainEqual({
      event: "unsafe export ignored",
      exportKey: "unsafe",
      moduleId: "alpha",
      reason: "unsafe export value",
      runtimeId: handle.id,
      severity: "warn"
    });
  });

  test("document-like objects are treated as unsafe candidates", () => {
    const documentLike = { nodeType: 9, documentElement: {} };
    const { handle, runtime } = createSafetyFixture({
      moduleExports: { documentLike }
    });
    const modules: unknown[] = [];
    observeRuntimeFactories(handle, {
      onModule(event) {
        modules.push(...event.candidates);
      }
    });

    runtime.require("alpha");

    expect(modules).toEqual([runtime.require.c.alpha?.exports]);
  });

  test("proxy-like values that satisfy arbitrary properties are ignored", () => {
    const arbitraryProxy = new Proxy({}, {
      has: () => true,
      get: () => true
    });
    const { handle, runtime } = createSafetyFixture({
      moduleExports: { arbitraryProxy }
    });
    const modules: unknown[] = [];
    observeRuntimeFactories(handle, {
      onModule(event) {
        modules.push(...event.candidates);
      }
    });

    runtime.require("alpha");

    expect(modules).toEqual([runtime.require.c.alpha?.exports]);
  });

  test("every mutation emits a diagnostic", () => {
    const { diagnostics, handle, runtime } = createSafetyFixture({
      moduleExports: { unsafe: new Uint8Array([1]) }
    });
    observeRuntimeFactories(handle, { diagnostics, unsafeExportMutation: true });

    runtime.require("alpha");

    expect(diagnostics).toContainEqual({
      event: "unsafe export mutation",
      exportKey: "unsafe",
      moduleId: "alpha",
      reason: "made non-enumerable",
      runtimeId: handle.id,
      severity: "warn"
    });
  });
});

function track(controller: CaptureController) {
  controllers.push(controller);
  return controller;
}

function createSafetyFixture(options: {
  customFactory?: SyntheticModuleFactory;
  moduleExports?: unknown;
  throwingExportGetters?: Record<PropertyKey, Error>;
} = {}) {
  const diagnostics: Array<ObservationDiagnostic | Record<string, unknown>> = [];
  const runtime = createSyntheticRuntime({
    modules: {
      alpha: {
        ...(options.customFactory != null ? { customFactory: options.customFactory } : {}),
        exports: options.moduleExports ?? { value: true },
        ...(options.throwingExportGetters != null
          ? { throwingExportGetters: options.throwingExportGetters }
          : {})
      }
    }
  });
  const handle = createRuntimeRegistry().registerRuntime(runtime.require);
  return { diagnostics, handle, runtime };
}
