import { afterEach, describe, expect, test } from "vitest";

import {
  evaluateRuntimeCandidate,
  installCapture,
  type CaptureController
} from "../../src/capture.js";
import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import { createSyntheticRuntime } from "../../src/test-runtime.js";

const controllers: CaptureController[] = [];

afterEach(() => {
  while (controllers.length > 0) {
    controllers.pop()?.dispose();
  }
});

describe("capture installation contract", () => {
  test("installs global capture hook once", () => {
    const registry = createRuntimeRegistry();
    const first = track(installCapture({ registry }));
    const second = track(installCapture({ registry }));

    expect(first.hookInstalled).toBe(true);
    expect(second.hookInstalled).toBe(false);
    expect(first.property).toBe("m");
    expect(second.property).toBe("m");
  });

  test("handles repeated installation according to controller policy", () => {
    const registry = createRuntimeRegistry();
    const first = track(installCapture({ registry }));
    const second = track(installCapture({ registry }));

    expect(first.registry).toBe(registry);
    expect(second.registry).toBe(registry);
    expect(first).not.toBe(second);
  });

  test("captures runtime when factory map is assigned after installation", () => {
    const registry = createRuntimeRegistry();
    track(installCapture({ registry }));
    const runtime = makeStrongRequire();

    runtime.m = { alpha: () => undefined };

    expect(registry.getAll()).toHaveLength(1);
    expect(registry.getActive()?.require).toBe(runtime);
  });

  test("ignores non-runtime functions", () => {
    const registry = createRuntimeRegistry();
    const diagnostics: unknown[] = [];
    track(installCapture({ diagnostics, registry }));
    const fn = makeRequire();

    fn.m = {};

    expect(registry.getAll()).toHaveLength(0);
    expect(diagnostics).toContainEqual({
      event: "runtime candidate rejected",
      method: "runtime-property",
      reason: "empty factory map not allowed",
      severity: "warn"
    });
  });

  test("accepts runtime through caller predicate after hard checks", () => {
    const registry = createRuntimeRegistry();
    track(installCapture({
      acceptRuntime: () => true,
      registry
    }));
    const runtime = makeRequire({ c: {} });

    runtime.m = { alpha: () => undefined };

    expect(registry.getAll()).toHaveLength(1);
    expect(registry.getActive()?.metadata.acceptedByCaller).toBe(true);
  });

  test("rejects runtime through caller predicate", () => {
    const registry = createRuntimeRegistry();
    track(installCapture({
      rejectRuntime: () => true,
      registry
    }));
    const runtime = makeStrongRequire();

    runtime.m = { alpha: () => undefined };

    expect(registry.getAll()).toHaveLength(0);
  });

  test("records runtime metadata", () => {
    const registry = createRuntimeRegistry();
    track(installCapture({ metadata: { origin: "unit" }, registry }));
    const runtime = makeStrongRequire();

    runtime.m = { alpha: () => undefined };

    expect(registry.getActive()?.metadata).toMatchObject({
      captureMethod: "runtime-property",
      origin: "unit",
      score: expect.any(Number)
    });
  });

  test("registers active runtime", () => {
    const registry = createRuntimeRegistry();
    track(installCapture({ registry }));
    const first = makeStrongRequire();
    const second = makeStrongRequire();

    first.m = { first: () => undefined };
    second.m = { second: () => undefined };

    expect(registry.getAll()).toHaveLength(2);
    expect(registry.getActive()?.require).toBe(second);
  });

  test("preserves runtime property enumerability expectations", () => {
    const registry = createRuntimeRegistry();
    track(installCapture({ registry }));
    const runtime = makeStrongRequire();

    runtime.m = { alpha: () => undefined };

    expect(Object.prototype.propertyIsEnumerable.call(Function.prototype, "m")).toBe(false);
    expect(Object.prototype.propertyIsEnumerable.call(runtime, "m")).toBe(true);
  });

  test("can dispose unused global hook", () => {
    const registry = createRuntimeRegistry();
    const controller = track(installCapture({ registry }));

    controller.dispose();
    const runtime = makeStrongRequire();
    runtime.m = { alpha: () => undefined };

    expect(registry.getAll()).toHaveLength(0);
  });

  test("captures through configured chunk-array fallback", () => {
    const registry = createRuntimeRegistry();
    const chunkGlobal: unknown[] = [];
    const runtime = makeStrongRequire();
    runtime.m = { alpha: () => undefined };
    const controller = track(installCapture({
      chunkGlobal,
      methods: ["chunk-array"],
      registry
    }));

    controller.captureFromChunkArray(() => runtime);

    expect(registry.getAll()).toHaveLength(1);
    expect(registry.getActive()?.metadata.captureMethod).toBe("chunk-array");
    expect(chunkGlobal).toHaveLength(1);
  });

  test("reports when capture method is disabled", () => {
    const registry = createRuntimeRegistry();
    const diagnostics: unknown[] = [];
    const controller = track(installCapture({
      diagnostics,
      methods: [],
      registry
    }));

    expect(controller.hookInstalled).toBe(false);
    expect(diagnostics).toContainEqual({
      event: "capture method disabled",
      method: "runtime-property",
      reason: "capture method disabled",
      severity: "warn"
    });
  });
});

describe("runtime acceptance policy contract", () => {
  test("rejects non-callable candidates", () => {
    expect(evaluateRuntimeCandidate({ candidate: {}, factoryMap: {} })).toMatchObject({
      accepted: false,
      reason: "not callable"
    });
  });

  test("rejects invalid factory maps", () => {
    expect(evaluateRuntimeCandidate({
      candidate: makeRequire(),
      factoryMap: null
    })).toMatchObject({
      accepted: false,
      reason: "invalid factory map"
    });
  });

  test("rejects empty factory maps unless empty mode is allowed", () => {
    expect(evaluateRuntimeCandidate({
      candidate: makeRequire({ c: {} }),
      factoryMap: {}
    })).toMatchObject({
      accepted: false,
      reason: "empty factory map not allowed"
    });
  });

  test("accepts strong candidates at default threshold", () => {
    expect(evaluateRuntimeCandidate({
      candidate: makeStrongRequire(),
      factoryMap: { alpha: () => undefined }
    })).toMatchObject({
      accepted: true,
      score: expect.any(Number)
    });
  });

  test("rejects weak candidates below default threshold", () => {
    expect(evaluateRuntimeCandidate({
      candidate: makeRequire(),
      factoryMap: { alpha: () => undefined }
    })).toMatchObject({
      accepted: false,
      reason: "score below threshold"
    });
  });

  test("accepts weaker valid candidates in loose mode", () => {
    expect(evaluateRuntimeCandidate({
      candidate: makeRequire(),
      factoryMap: { alpha: () => undefined },
      mode: "loose"
    })).toMatchObject({
      accepted: true
    });
  });

  test("rejects candidates below strict threshold in strict mode", () => {
    expect(evaluateRuntimeCandidate({
      candidate: makeRequire({ c: {} }),
      factoryMap: { alpha: () => undefined },
      mode: "strict"
    })).toMatchObject({
      accepted: false,
      reason: "score below threshold"
    });
  });

  test("caller accept predicate can force acceptance after hard checks", () => {
    expect(evaluateRuntimeCandidate({
      acceptRuntime: () => true,
      candidate: makeRequire(),
      factoryMap: { alpha: () => undefined }
    })).toMatchObject({
      accepted: true,
      acceptedByCaller: true
    });
  });

  test("caller reject predicate wins over scoring", () => {
    expect(evaluateRuntimeCandidate({
      candidate: makeStrongRequire(),
      factoryMap: { alpha: () => undefined },
      rejectRuntime: () => true
    })).toMatchObject({
      accepted: false,
      reason: "rejected by caller"
    });
  });

  test("every rejection emits a reason code", () => {
    const rejections = [
      evaluateRuntimeCandidate({ candidate: {}, factoryMap: {} }),
      evaluateRuntimeCandidate({ candidate: makeRequire(), factoryMap: null }),
      evaluateRuntimeCandidate({ candidate: makeRequire(), factoryMap: {} }),
      evaluateRuntimeCandidate({ candidate: makeRequire(), factoryMap: { alpha: () => undefined } })
    ];

    expect(rejections.every(result => !result.accepted && typeof result.reason === "string")).toBe(true);
  });

  test("accepted runtime metadata records score and markers", () => {
    const result = evaluateRuntimeCandidate({
      candidate: makeStrongRequire(),
      factoryMap: { alpha: () => undefined }
    });

    expect(result).toMatchObject({
      accepted: true,
      markers: expect.arrayContaining(["module cache", "chunk ensure", "export definition helper"]),
      score: expect.any(Number)
    });
  });
});

function track(controller: CaptureController) {
  controllers.push(controller);
  return controller;
}

function makeRequire(extra: Record<PropertyKey, unknown> = {}) {
  return Object.assign(function syntheticRequire() {
    return {};
  }, extra) as unknown as ReturnType<typeof createSyntheticRuntime>["require"];
}

function makeStrongRequire() {
  return makeRequire({
    c: {},
    d: () => undefined,
    e: async () => [],
    p: "/assets/",
    u: () => "chunk.js"
  });
}
