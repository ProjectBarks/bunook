import { describe, expect, test } from "vitest";

import { observeRuntimeFactories } from "../../src/observation.js";
import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import { createSyntheticRuntime } from "../../src/test-runtime.js";

describe("module execution observation contract", () => {
  test("notifies module listeners after factory execution", () => {
    const { handle } = createModuleExecutionFixture();
    const seen: unknown[] = [];

    observeRuntimeFactories(handle, {
      onModule: event => seen.push(event.exports)
    });
    handle.require("alpha");

    expect(seen).toEqual([{ alpha: true }]);
  });

  test("passes exports and module ID to listeners", () => {
    const { handle } = createModuleExecutionFixture();
    const seen: Array<Record<string, unknown>> = [];

    observeRuntimeFactories(handle, {
      onModule: event => seen.push({ moduleId: event.moduleId, exports: event.exports })
    });
    handle.require("alpha");

    expect(seen).toEqual([{ moduleId: "alpha", exports: { alpha: true } }]);
  });

  test("listener errors are reported but do not break factory execution", () => {
    const { diagnostics, handle } = createModuleExecutionFixture();

    observeRuntimeFactories(handle, {
      diagnostics,
      onModule() {
        throw new Error("module listener failed");
      }
    });

    expect(handle.require("alpha")).toEqual({ alpha: true });
    expect(diagnostics).toContainEqual({
      event: "module listener error",
      moduleId: "alpha",
      runtimeId: handle.id,
      severity: "warn",
      reason: "module listener failed"
    });
  });

  test("nullish exports do not trigger search candidates", () => {
    const { handle } = createModuleExecutionFixture();
    const seen: unknown[] = [];

    observeRuntimeFactories(handle, {
      onModule: event => seen.push(event.exports)
    });
    handle.require("nullish");

    expect(seen).toEqual([]);
  });

  test("nested exports are available after execution", () => {
    const { handle } = createModuleExecutionFixture();
    const seen: unknown[] = [];

    observeRuntimeFactories(handle, {
      onModule: event => seen.push(...event.candidates)
    });
    handle.require("nested");

    expect(seen).toEqual([
      { wrapper: { nested: true } },
      { nested: true }
    ]);
  });

  test("throwing export getters are skipped and reported", () => {
    const { diagnostics, handle } = createModuleExecutionFixture();
    let candidateCount = 0;

    observeRuntimeFactories(handle, {
      diagnostics,
      onModule: event => {
        candidateCount += event.candidates.length;
      }
    });
    handle.require("throwsOnRead");

    expect(candidateCount).toBe(1);
    expect(diagnostics).toContainEqual({
      event: "module export getter error",
      exportKey: "unstable",
      moduleId: "throwsOnRead",
      runtimeId: handle.id,
      severity: "warn",
      reason: "getter failed"
    });
  });

  test("unsafe exports can be ignored without crashing", () => {
    const { handle } = createModuleExecutionFixture();
    const seen: unknown[] = [];

    observeRuntimeFactories(handle, {
      onModule: event => seen.push(...event.candidates)
    });
    handle.require("unsafe");

    expect(seen).toEqual([]);
  });

  test("unsafe export mutation is disabled by default", () => {
    const { handle } = createModuleExecutionFixture();

    observeRuntimeFactories(handle);
    const exports = handle.require("unsafeObject");

    expect(Object.prototype.propertyIsEnumerable.call(exports, "windowLike")).toBe(true);
  });

  test("unsafe export mutation only occurs when configured", () => {
    const { handle } = createModuleExecutionFixture();

    observeRuntimeFactories(handle, {
      unsafeExportMutation: true
    });
    const exports = handle.require("unsafeObject");

    expect(Object.prototype.propertyIsEnumerable.call(exports, "windowLike")).toBe(false);
  });
});

function createModuleExecutionFixture() {
  const globalLike = globalThis;
  const runtime = createSyntheticRuntime({
    modules: {
      alpha: {
        exports: { alpha: true }
      },
      nullish: {
        exports: null
      },
      nested: {
        exports: {
          wrapper: { nested: true }
        }
      },
      throwsOnRead: {
        throwingExportGetters: {
          unstable: new Error("getter failed")
        }
      },
      unsafe: {
        exports: globalLike
      },
      unsafeObject: {
        exports: {
          safe: true,
          windowLike: globalLike
        }
      }
    }
  });
  const registry = createRuntimeRegistry();
  const handle = registry.registerRuntime(runtime.require);
  const diagnostics: Array<Record<string, unknown>> = [];

  return { diagnostics, handle, runtime };
}
