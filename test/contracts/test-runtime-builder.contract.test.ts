import { describe, expect, test } from "vitest";

import { createSyntheticRuntime } from "../../src/test-runtime.js";

describe("synthetic runtime builder contract", () => {
  test("builds webpack 5-like browser runtime", () => {
    const runtime = createSyntheticRuntime({ variant: "webpack5" });

    expect(runtime.require.m).toEqual({});
    expect(runtime.require.c).toEqual({});
    expect(runtime.require.e).toBeTypeOf("function");
    expect(runtime.require.d).toBeTypeOf("function");
    expect(runtime.require.u).toBeTypeOf("function");
    expect(runtime.require.p).toBe("/assets/");
    expect(runtime.variant).toBe("webpack5");
  });

  test("builds webpack 4-like browser runtime", () => {
    const runtime = createSyntheticRuntime({ variant: "webpack4" });

    expect(runtime.require.m).toEqual({});
    expect(runtime.require.c).toEqual({});
    expect(runtime.require.e).toBeTypeOf("function");
    expect(runtime.require.p).toBe("");
    expect(runtime.variant).toBe("webpack4");
  });

  test("builds runtime with no chunk loader", () => {
    const runtime = createSyntheticRuntime({ chunkLoader: false });

    expect(runtime.require.e).toBeUndefined();
  });

  test("builds runtime with chunk loader but no public path", () => {
    const runtime = createSyntheticRuntime({ publicPath: undefined });

    expect(runtime.require.e).toBeTypeOf("function");
    expect(runtime.require.p).toBeUndefined();
  });

  test("builds runtime with pre-populated factories", () => {
    const runtime = createSyntheticRuntime({
      modules: {
        alpha: {
          exports: { ready: true }
        }
      }
    });

    expect(runtime.require.m.alpha).toBeTypeOf("function");
    expect(runtime.require("alpha")).toEqual({ ready: true });
    expect(runtime.require.c.alpha?.loaded).toBe(true);
  });

  test("builds runtime with delayed factory registration", () => {
    const runtime = createSyntheticRuntime();

    expect(runtime.require.m.later).toBeUndefined();

    runtime.registerModule("later", { exports: { delayed: true } });

    expect(runtime.require.m.later).toBeTypeOf("function");
    expect(runtime.require("later")).toEqual({ delayed: true });
  });

  test("builds runtime with delayed module execution", () => {
    const runtime = createSyntheticRuntime({
      modules: {
        lazy: {
          exports: { loaded: true }
        }
      }
    });

    expect(runtime.require.c.lazy).toBeUndefined();

    const exports = runtime.require("lazy");

    expect(exports).toEqual({ loaded: true });
    expect(runtime.require.c.lazy?.loaded).toBe(true);
  });

  test("builds runtime with factory errors", () => {
    const runtime = createSyntheticRuntime({
      modules: {
        broken: {
          factoryError: new Error("factory failed")
        }
      }
    });

    expect(() => runtime.require("broken")).toThrow("factory failed");
    expect(runtime.require.c.broken?.loaded).toBe(false);
    expect(runtime.require.c.broken?.error).toBeInstanceOf(Error);
  });

  test("builds runtime with throwing export getters", () => {
    const runtime = createSyntheticRuntime({
      modules: {
        throwsOnRead: {
          throwingExportGetters: {
            unstable: new Error("getter failed")
          }
        }
      }
    });

    const exports = runtime.require("throwsOnRead");

    expect(() => exports.unstable).toThrow("getter failed");
    expect(runtime.require.c.throwsOnRead?.loaded).toBe(true);
  });

  test("builds two independent runtimes in the same process", () => {
    const first = createSyntheticRuntime({
      modules: { shared: { exports: { runtime: "first" } } }
    });
    const second = createSyntheticRuntime({
      modules: { shared: { exports: { runtime: "second" } } }
    });

    expect(first.require).not.toBe(second.require);
    expect(first.require("shared")).toEqual({ runtime: "first" });
    expect(second.require("shared")).toEqual({ runtime: "second" });
  });

  test("builds two runtimes sharing a module ID with different factories", () => {
    const first = createSyntheticRuntime({
      modules: { 42: { exports: { value: "first" } } }
    });
    const second = createSyntheticRuntime({
      modules: { 42: { exports: { value: "second" } } }
    });

    expect(first.require.m[42]).not.toBe(second.require.m[42]);
    expect(first.require(42)).toEqual({ value: "first" });
    expect(second.require(42)).toEqual({ value: "second" });
  });
});
