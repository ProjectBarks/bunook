import { describe, expect, test } from "vitest";

import { findFactory, findFactoryId, searchFactories } from "../../src/factory-search.js";
import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import { createSyntheticRuntime } from "../../src/test-runtime.js";

describe("factory source search contract", () => {
  test("source search matches string matcher", () => {
    const { handle } = createFactorySearchFixture();

    expect(searchFactories(handle, ["alpha-source"])).toEqual([
      {
        moduleId: "alpha",
        factory: handle.factoryMap.alpha
      }
    ]);
  });

  test("source search matches regular expression matcher", () => {
    const { handle } = createFactorySearchFixture();

    expect(searchFactories(handle, [/beta-\w+/])).toEqual([
      {
        moduleId: "beta",
        factory: handle.factoryMap.beta
      }
    ]);
  });

  test("source search requires every matcher", () => {
    const { handle } = createFactorySearchFixture();

    expect(searchFactories(handle, ["shared-source", "second"])).toEqual([
      {
        moduleId: "sharedSecond",
        factory: handle.factoryMap.sharedSecond
      }
    ]);
  });

  test("source search resets global regular expression state", () => {
    const { handle } = createFactorySearchFixture();
    const matcher = /alpha-source/g;

    expect(searchFactories(handle, [matcher])).toHaveLength(1);
    expect(searchFactories(handle, [matcher])).toHaveLength(1);
    expect(matcher.lastIndex).toBe(0);
  });

  test("source search returns module IDs and factory records", () => {
    const { handle } = createFactorySearchFixture();

    expect(searchFactories(handle, ["shared-source"])).toEqual([
      {
        moduleId: "sharedFirst",
        factory: handle.factoryMap.sharedFirst
      },
      {
        moduleId: "sharedSecond",
        factory: handle.factoryMap.sharedSecond
      }
    ]);
  });

  test("factory ID search returns first match in stable scan order", () => {
    const { handle } = createFactorySearchFixture();

    expect(findFactoryId(handle, ["shared-source"])).toBe("sharedFirst");
  });

  test("factory lookup returns factory for first matching ID", () => {
    const { handle } = createFactorySearchFixture();

    expect(findFactory(handle, ["shared-source"])).toBe(handle.factoryMap.sharedFirst);
  });

  test("factory lookup returns null when no match exists", () => {
    const { handle } = createFactorySearchFixture();

    expect(findFactory(handle, ["missing-source"])).toBeNull();
  });

  test("factory search handles source accessor failures", () => {
    const { diagnostics, handle } = createFactorySearchFixture();

    expect(searchFactories(handle, ["anything"], { diagnostics })).toEqual([]);
    expect(diagnostics).toEqual([
      {
        event: "factory source access failed",
        moduleId: "brokenSource",
        runtimeId: handle.id,
        severity: "warn",
        reason: "factory source unavailable"
      }
    ]);
  });
});

function createFactorySearchFixture() {
  const runtime = createSyntheticRuntime({
    modules: {
      alpha: {
        exports: {},
        factorySource: "function alphaFactory(){ alpha-source unique-alpha }"
      },
      beta: {
        exports: {},
        factorySource: "function betaFactory(){ beta-source unique-beta }"
      },
      sharedFirst: {
        exports: {},
        factorySource: "function firstFactory(){ shared-source first }"
      },
      sharedSecond: {
        exports: {},
        factorySource: "function secondFactory(){ shared-source second }"
      },
      brokenSource: {
        exports: {},
        factorySourceError: new Error("factory source unavailable")
      }
    }
  });
  const registry = createRuntimeRegistry();
  const handle = registry.registerRuntime(runtime.require);
  const diagnostics: Array<Record<string, unknown>> = [];

  return { diagnostics, handle, runtime };
}
