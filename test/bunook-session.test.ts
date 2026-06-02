import { describe, expect, it } from "vitest";

import { createBunook, Filters } from "../src/index.js";
import { createSyntheticRuntime } from "../src/testing.js";

describe("bunook session api", () => {
  it("binds search and wait helpers to an active runtime", async () => {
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

    runtime.require("auth");
    const bunook = createBunook({ runtime: runtime.require, capture: false });

    await expect(bunook.waitForRuntime()).resolves.toMatchObject({ id: "runtime-0" });
    expect(bunook.findOrThrow(Filters.props("getToken", "isAuthenticated"))).toBe(
      runtime.require("auth").default
    );
    await expect(bunook.waitFor(Filters.props("getToken", "isAuthenticated"))).resolves.toBe(
      runtime.require("auth").default
    );

    bunook.dispose();
    bunook.dispose();
  });

  it("loads chunk entries through the active runtime", async () => {
    const runtime = createSyntheticRuntime({
      modules: {
        entry: { exports: { loaded: true } }
      }
    });
    const bunook = createBunook({ runtime: runtime.require, capture: false });

    await expect(bunook.load(["chunk"])).resolves.toEqual({
      chunkIds: ["chunk"],
      runtimeId: "runtime-0"
    });
    await expect(bunook.loadEntry(["chunk"], "entry")).resolves.toEqual({
      loaded: true
    });
  });

  it("throws clearly when no runtime is available", () => {
    const bunook = createBunook({ capture: false });

    expect(() => bunook.findOrThrow(Filters.props("anything"))).toThrow(
      "bunook: no runtime is available"
    );
  });
});
