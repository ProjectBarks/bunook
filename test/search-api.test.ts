import { describe, expect, it } from "vitest";

import { Filters, find, findAll, findBulk, findOrThrow, findWithMeta } from "../src/index.js";
import { createRuntimeRegistry } from "../src/core.js";
import { createSyntheticRuntime } from "../src/testing.js";

describe("search api", () => {
  it("splits value search from metadata search", () => {
    const { handle, value } = createSearchFixture();

    expect(find(handle, Filters.props("getToken", "isAuthenticated"))).toBe(value);
    expect(findWithMeta(handle, Filters.props("getToken", "isAuthenticated"))).toEqual({
      moduleId: "auth",
      value
    });
  });

  it("throws a clear error when required search misses", () => {
    const { handle } = createSearchFixture();

    expect(() => findOrThrow(handle, Filters.props("missing"))).toThrow(
      "bunook: no module matched the provided filter"
    );
  });

  it("preserves ordered bulk search results", () => {
    const { handle, value } = createSearchFixture();

    expect(findAll(handle, Filters.props("getToken"))).toEqual([value]);
    expect(
      findBulk(handle, [
        Filters.props("getToken", "isAuthenticated"),
        Filters.props("missing")
      ])
    ).toEqual([value, null]);
  });
});

function createSearchFixture() {
  const runtime = createSyntheticRuntime({
    modules: {
      auth: {
        exports: {
          default: {
            getToken: () => "token",
            isAuthenticated: () => true
          }
        }
      }
    }
  });
  const registry = createRuntimeRegistry();
  const handle = registry.registerRuntime(runtime.require);
  runtime.require("auth");

  return { handle, runtime, value: runtime.require("auth").default };
}
