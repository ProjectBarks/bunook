import { afterEach, describe, expect, test, vi } from "vitest";

import { installCapture, type CaptureController } from "../../src/capture.js";
import { observeRuntimeFactories } from "../../src/observation.js";
import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import { createSyntheticRuntime } from "../../src/test-runtime.js";

const controllers: CaptureController[] = [];

afterEach(() => {
  while (controllers.length > 0) {
    controllers.pop()?.dispose();
  }
});

describe("disposal contract", () => {
  test("clears listeners", () => {
    const { handle } = createDisposalFixture();
    const onModule = vi.fn();
    const observation = observeRuntimeFactories(handle, { onModule });

    observation.dispose();
    handle.require("alpha");

    expect(onModule).not.toHaveBeenCalled();
  });

  test("stops future runtime capture", () => {
    const registry = createRuntimeRegistry();
    const controller = track(installCapture({ registry }));

    controller.dispose();
    const runtime = createSyntheticRuntime({
      modules: { alpha: { exports: { alpha: true } } }
    });
    delete (runtime.require as Partial<typeof runtime.require>).m;
    runtime.require.m = { alpha: () => undefined };

    expect(registry.getAll()).toHaveLength(0);
  });

  test("stops future factory observation when possible", () => {
    const { handle, runtime } = createDisposalFixture();
    const onFactory = vi.fn();
    const observation = observeRuntimeFactories(handle, { onFactory });

    observation.dispose();
    runtime.registerModule("future", { exports: { future: true } });

    expect(onFactory).toHaveBeenCalledTimes(1);
  });

  test("marks registry entries disposed", () => {
    const registry = createRuntimeRegistry();
    const controller = track(installCapture({ registry }));
    const runtime = createSyntheticRuntime({
      modules: { alpha: { exports: { alpha: true } } }
    });
    delete (runtime.require as Partial<typeof runtime.require>).m;
    runtime.require.m = runtime.require.m = { alpha: () => undefined };
    const handle = registry.getActive();

    controller.dispose();

    expect(handle?.disposed).toBe(true);
  });

  test("is idempotent", () => {
    const registry = createRuntimeRegistry();
    const controller = track(installCapture({ registry }));

    expect(() => {
      controller.dispose();
      controller.dispose();
    }).not.toThrow();
  });

  test("does not mutate already captured runtime state unless configured", () => {
    const { handle, runtime } = createDisposalFixture();
    const observation = observeRuntimeFactories(handle);
    const observedMap = runtime.require.m;
    const observedFactory = runtime.require.m.alpha;

    observation.dispose();

    expect(runtime.require.m).toBe(observedMap);
    expect(runtime.require.m.alpha).toBe(observedFactory);
  });

  test("removes global hook only if descriptor is Bunook-owned", () => {
    const original = Object.getOwnPropertyDescriptor(Function.prototype, "m");
    const controller = track(installCapture({ registry: createRuntimeRegistry() }));
    Object.defineProperty(Function.prototype, "m", {
      configurable: true,
      value: "foreign"
    });

    controller.dispose();

    expect(Object.getOwnPropertyDescriptor(Function.prototype, "m")).toMatchObject({
      value: "foreign"
    });

    if (original != null) {
      Object.defineProperty(Function.prototype, "m", original);
    } else {
      Reflect.deleteProperty(Function.prototype, "m");
    }
  });

  test("documents wrappers that cannot be fully restored", () => {
    const { handle } = createDisposalFixture();
    const observation = observeRuntimeFactories(handle);

    expect(observation.dispose()).toEqual({
      limitations: ["factory wrappers remain installed"]
    });
  });
});

function track(controller: CaptureController) {
  controllers.push(controller);
  return controller;
}

function createDisposalFixture() {
  const runtime = createSyntheticRuntime({
    modules: {
      alpha: { exports: { alpha: true } }
    }
  });
  const handle = createRuntimeRegistry().registerRuntime(runtime.require);
  return { handle, runtime };
}
