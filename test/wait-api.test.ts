import { describe, expect, it } from "vitest";

import { Filters, waitFor, waitForWithMeta } from "../src/index.js";
import { createRuntimeRegistry } from "../src/core.js";
import { createSyntheticRuntime } from "../src/testing.js";

describe("wait api", () => {
  it("resolves waitFor to the matching value", async () => {
    const { handle, value } = createWaitFixture({ executeReady: true });

    await expect(waitFor(handle, Filters.props("ready", "send"))).resolves.toBe(value);
  });

  it("resolves waitForWithMeta to the matching metadata", async () => {
    const { handle, value } = createWaitFixture({ executeReady: true });

    await expect(waitForWithMeta(handle, Filters.props("ready", "send"))).resolves.toEqual({
      moduleId: "ready",
      value
    });
  });

  it("rejects timeout waits with the stable wait error", async () => {
    const { handle } = createWaitFixture();

    await expect(waitFor(handle, Filters.props("missing"), { timeoutMs: 1 })).rejects.toThrow(
      "Bunook waitFor timed out"
    );
  });
});

function createWaitFixture(options: { executeReady?: boolean } = {}) {
  const runtime = createSyntheticRuntime({
    modules: {
      ready: {
        exports: { ready: true, send: () => undefined }
      }
    }
  });
  const registry = createRuntimeRegistry();
  const handle = registry.registerRuntime(runtime.require);

  if (options.executeReady) {
    runtime.require("ready");
  }

  return { handle, runtime, value: runtime.require("ready") };
}
