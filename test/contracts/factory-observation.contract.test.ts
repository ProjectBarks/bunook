import { describe, expect, test } from "vitest";

import { observeRuntimeFactories } from "../../src/observation.js";
import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import { createSyntheticRuntime } from "../../src/test-runtime.js";

describe("factory map observation contract", () => {
  test("observes all pre-populated factories when runtime is registered", () => {
    const { handle } = createObservationFixture();
    const events: Array<PropertyKey> = [];

    observeRuntimeFactories(handle, {
      onFactory: record => events.push(record.moduleId)
    });

    expect(events).toEqual(["alpha", "beta"]);
  });

  test("observes future factory assignment", () => {
    const { handle, runtime } = createObservationFixture();
    const events: Array<PropertyKey> = [];

    observeRuntimeFactories(handle, {
      onFactory: record => events.push(record.moduleId)
    });
    runtime.registerModule("future", { exports: { future: true } });

    expect(events).toEqual(["alpha", "beta", "future"]);
  });

  test("does not notify twice for one registration operation", () => {
    const { handle, runtime } = createObservationFixture();
    const events: Array<PropertyKey> = [];

    observeRuntimeFactories(handle, {
      onFactory: record => events.push(record.moduleId)
    });
    runtime.registerModule("future", { exports: { future: true } });

    expect(events.filter(moduleId => moduleId === "future")).toHaveLength(1);
  });

  test("preserves original factory source accessor", () => {
    const { handle } = createObservationFixture();

    observeRuntimeFactories(handle);

    expect(handle.factoryMap.alpha?.toString()).toBe("function alphaFactory(){ alpha-source }");
  });

  test("preserves factory call this value", () => {
    const { handle } = createObservationFixture({
      modules: {
        thisAware: {
          customFactory(module) {
            module.exports = { thisValue: this };
          }
        }
      }
    });
    const thisArg = { marker: "this-arg" };

    observeRuntimeFactories(handle);

    const module = { id: "thisAware", exports: {}, loaded: false };
    handle.factoryMap.thisAware?.call(thisArg, module, module.exports, handle.require);

    expect(module.exports).toEqual({ thisValue: thisArg });
  });

  test("preserves factory argument list", () => {
    const { handle } = createObservationFixture({
      modules: {
        argsAware: {
          customFactory(module, exports, require) {
            module.exports = {
              sameModule: module.id === "argsAware",
              sameExports: exports === module.exports,
              sameRequire: require === handle.require
            };
          }
        }
      }
    });

    observeRuntimeFactories(handle);

    expect(handle.require("argsAware")).toEqual({
      sameModule: true,
      sameExports: true,
      sameRequire: true
    });
  });

  test("preserves factory return value", () => {
    const { handle } = createObservationFixture({
      modules: {
        returnsValue: {
          customFactory() {
            return "factory-return";
          }
        }
      }
    });

    observeRuntimeFactories(handle);

    const module = { id: "returnsValue", exports: {}, loaded: false };
    expect(handle.factoryMap.returnsValue?.(module, module.exports, handle.require)).toBe("factory-return");
  });

  test("forwards factory thrown errors", () => {
    const { handle } = createObservationFixture({
      modules: {
        broken: {
          factoryError: new Error("factory failed")
        }
      }
    });

    observeRuntimeFactories(handle);

    expect(() => handle.require("broken")).toThrow("factory failed");
  });

  test("avoids double wrapping", () => {
    const { handle } = createObservationFixture();

    observeRuntimeFactories(handle);
    const wrappedOnce = handle.factoryMap.alpha;
    observeRuntimeFactories(handle);

    expect(handle.factoryMap.alpha).toBe(wrappedOnce);
  });

  test("exposes original factory metadata", () => {
    const { handle } = createObservationFixture();
    const observation = observeRuntimeFactories(handle);

    const record = observation.getFactoryRecord("alpha");

    expect(record?.moduleId).toBe("alpha");
    expect(record?.originalFactory).not.toBe(record?.observedFactory);
    expect(record?.observedFactory).toBe(handle.factoryMap.alpha);
  });

  test("handles symbol module IDs", () => {
    const moduleId = Symbol("symbolModule");
    const { handle } = createObservationFixture();
    const events: Array<PropertyKey> = [];

    observeRuntimeFactories(handle, {
      onFactory: record => events.push(record.moduleId)
    });
    handle.factoryMap[moduleId] = () => undefined;

    expect(events).toContain(moduleId);
  });

  test("handles numeric module IDs", () => {
    const { handle } = createObservationFixture({
      modules: {
        42: { exports: { numeric: true } }
      }
    });
    const events: Array<PropertyKey> = [];

    observeRuntimeFactories(handle, {
      onFactory: record => events.push(record.moduleId)
    });

    expect(events).toContain("42");
  });

  test("handles string module IDs", () => {
    const { handle } = createObservationFixture();
    const events: Array<PropertyKey> = [];

    observeRuntimeFactories(handle, {
      onFactory: record => events.push(record.moduleId)
    });

    expect(events).toContain("alpha");
  });
});

describe("factory execution observation contract", () => {
  test("recovers original factory before execution", () => {
    const { handle } = createObservationFixture();
    const observation = observeRuntimeFactories(handle);

    handle.require("alpha");

    expect(observation.getFactoryRecord("alpha")?.originalFactory.toString()).toBe(
      "function alphaFactory(){ alpha-source }"
    );
  });

  test("calls original factory with original this and arguments", () => {
    const { handle } = createObservationFixture({
      modules: {
        argsAware: {
          customFactory(module, exports, require) {
            module.exports = {
              id: module.id,
              sameExports: exports === module.exports,
              sameRequire: require === handle.require
            };
          }
        }
      }
    });

    observeRuntimeFactories(handle);

    expect(handle.require("argsAware")).toEqual({
      id: "argsAware",
      sameExports: true,
      sameRequire: true
    });
  });

  test("preserves webpack original return value", () => {
    const { handle } = createObservationFixture({
      modules: {
        returnsValue: {
          customFactory() {
            return "original-return";
          }
        }
      }
    });

    observeRuntimeFactories(handle);

    const module = { id: "returnsValue", exports: {}, loaded: false };
    expect(handle.factoryMap.returnsValue?.(module, module.exports, handle.require)).toBe("original-return");
  });

  test("preserves webpack original thrown error behavior", () => {
    const { handle } = createObservationFixture({
      modules: {
        broken: {
          factoryError: new Error("original error")
        }
      }
    });

    observeRuntimeFactories(handle);

    expect(() => handle.require("broken")).toThrow("original error");
  });

  test("reports wrapper listener errors without breaking execution", () => {
    const { handle } = createObservationFixture();
    const diagnostics: Array<Record<string, unknown>> = [];

    observeRuntimeFactories(handle, {
      diagnostics,
      onFactoryExecuted() {
        throw new Error("listener failed");
      }
    });

    expect(handle.require("alpha")).toEqual({ alpha: true });
    expect(diagnostics).toContainEqual({
      event: "factory execution listener error",
      moduleId: "alpha",
      runtimeId: handle.id,
      severity: "warn",
      reason: "listener failed"
    });
  });
});

function createObservationFixture(options: Parameters<typeof createSyntheticRuntime>[0] = {}) {
  const runtime = createSyntheticRuntime({
    modules: {
      alpha: {
        exports: { alpha: true },
        factorySource: "function alphaFactory(){ alpha-source }"
      },
      beta: {
        exports: { beta: true },
        factorySource: "function betaFactory(){ beta-source }"
      },
      ...(options.modules ?? {})
    }
  });
  const registry = createRuntimeRegistry();
  const handle = registry.registerRuntime(runtime.require);

  return { handle, runtime };
}
