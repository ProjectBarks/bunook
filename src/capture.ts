import {
  createRuntimeRegistry,
  type RuntimeRegistry
} from "./runtime-registry.js";
import type { SyntheticWebpackRequire } from "./test-runtime.js";

export type CaptureMethod = "chunk-array" | "runtime-property";
export type CaptureMode = "default" | "loose" | "strict";

export type RuntimeCandidateContext = {
  candidate: unknown;
  factoryMap: unknown;
  method?: CaptureMethod;
  mode?: CaptureMode;
};

export type RuntimeAcceptanceResult = {
  accepted: boolean;
  acceptedByCaller?: boolean;
  markers: string[];
  reason?: string;
  score: number;
};

export type CaptureDiagnostic = {
  event: "capture method disabled" | "runtime candidate rejected" | "runtime registered";
  method: CaptureMethod;
  reason?: string;
  runtimeId?: string;
  severity: "info" | "warn";
};

export type CaptureOptions = {
  acceptEmptyFactoryMap?: boolean;
  acceptRuntime?: (context: RuntimeCandidateContext) => boolean;
  chunkGlobal?: unknown[];
  diagnostics?: unknown[];
  metadata?: Record<string, unknown>;
  methods?: CaptureMethod[];
  mode?: CaptureMode;
  property?: PropertyKey;
  registry?: RuntimeRegistry;
  rejectRuntime?: (context: RuntimeCandidateContext) => boolean;
};

export type CaptureController = {
  captureFromChunkArray: (runtimeFactory?: () => SyntheticWebpackRequire) => void;
  dispose: () => void;
  hookInstalled: boolean;
  property: PropertyKey;
  registry: RuntimeRegistry;
};

type HookState = {
  activeControllers: Set<CaptureControllerInternal>;
  installedDescriptor: PropertyDescriptor;
  previousDescriptor?: PropertyDescriptor;
  property: PropertyKey;
};

type CaptureControllerInternal = CaptureController & {
  options: Required<Pick<CaptureOptions, "mode" | "property" | "registry">> & CaptureOptions & {
    capturedRuntimeIds: Set<string>;
  };
  disposed: boolean;
};

const hookStates = new Map<PropertyKey, HookState>();

export function installCapture(options: CaptureOptions = {}): CaptureController {
  const methods = options.methods ?? ["runtime-property"];
  const property = options.property ?? "m";
  const registry = options.registry ?? createRuntimeRegistry();
  const capturedRuntimeIds = new Set<string>();
  const normalizedOptions = {
    ...options,
    capturedRuntimeIds,
    mode: options.mode ?? "default",
    property,
    registry
  };
  let hookInstalled = false;

  const controller: CaptureControllerInternal = {
    captureFromChunkArray(runtimeFactory) {
      if (!methods.includes("chunk-array")) {
        report(options, {
          event: "capture method disabled",
          method: "chunk-array",
          reason: "capture method disabled",
          severity: "warn"
        });
        return;
      }

      if (runtimeFactory != null) {
        options.chunkGlobal?.push(["bunook-capture", {}, runtimeFactory]);
        captureRuntime(runtimeFactory(), "chunk-array", normalizedOptions);
        return;
      }

      options.chunkGlobal?.push([
        ["bunook-capture"],
        {},
        (runtime: SyntheticWebpackRequire) => {
          captureRuntime(runtime, "chunk-array", normalizedOptions);
        }
      ]);
    },
    dispose() {
      if (controller.disposed) {
        return;
      }
      controller.disposed = true;

      for (const runtimeId of capturedRuntimeIds) {
        registry.disposeRuntime(runtimeId);
      }

      const state = hookStates.get(property);
      state?.activeControllers.delete(controller);
      if (state != null && state.activeControllers.size === 0) {
        const currentDescriptor = Object.getOwnPropertyDescriptor(Function.prototype, property);
        if (descriptorMatches(currentDescriptor, state.installedDescriptor)) {
          if (state.previousDescriptor != null) {
            Object.defineProperty(Function.prototype, property, state.previousDescriptor);
          } else {
            Reflect.deleteProperty(Function.prototype, property);
          }
        }
        hookStates.delete(property);
      }
    },
    disposed: false,
    hookInstalled,
    options: normalizedOptions,
    property,
    registry
  };

  if (!methods.includes("runtime-property")) {
    report(options, {
      event: "capture method disabled",
      method: "runtime-property",
      reason: "capture method disabled",
      severity: "warn"
    });
    return controller;
  }

  const existing = hookStates.get(property);
  if (existing != null) {
    existing.activeControllers.add(controller);
    return controller;
  }

  const previousDescriptor = Object.getOwnPropertyDescriptor(Function.prototype, property);
  const hookGetter = function bunookRuntimeMapGetter() {
    return undefined;
  };
  const hookSetter = function bunookRuntimeMapSetter(this: unknown, value: unknown) {
    Object.defineProperty(this, property, {
      configurable: true,
      enumerable: true,
      value,
      writable: true
    });

    for (const activeController of state.activeControllers) {
      captureRuntime(this, "runtime-property", activeController.options);
    }
  };
  const installedDescriptor: PropertyDescriptor = {
    configurable: true,
    enumerable: false,
    get: hookGetter,
    set: hookSetter
  };
  const state: HookState = {
    activeControllers: new Set([controller]),
    installedDescriptor,
    ...(previousDescriptor != null ? { previousDescriptor } : {}),
    property
  };
  hookStates.set(property, state);

  Object.defineProperty(Function.prototype, property, installedDescriptor);

  controller.hookInstalled = true;
  hookInstalled = true;
  return controller;
}

export function evaluateRuntimeCandidate(
  context: RuntimeCandidateContext & {
    acceptEmptyFactoryMap?: boolean;
    acceptRuntime?: (context: RuntimeCandidateContext) => boolean;
    rejectRuntime?: (context: RuntimeCandidateContext) => boolean;
  }
): RuntimeAcceptanceResult {
  const markers: string[] = [];
  let score = 0;

  if (typeof context.candidate !== "function") {
    return reject("not callable", score, markers);
  }

  if (!isObjectLike(context.factoryMap)) {
    return reject("invalid factory map", score, markers);
  }
  const factoryMap = context.factoryMap;
  const candidate = context.candidate as Record<PropertyKey, any>;

  const factoryValues = Reflect.ownKeys(factoryMap)
    .map(key => factoryMap[key])
    .filter(value => typeof value === "function");
  if (factoryValues.length === 0 && context.acceptEmptyFactoryMap !== true) {
    return reject("empty factory map not allowed", score, markers);
  }

  if (context.rejectRuntime?.(context)) {
    return reject("rejected by caller", score, markers);
  }

  if (factoryValues.length > 0) {
    score += 3;
    markers.push("callable factory");
  }

  if (isObjectLike(candidate.c)) {
    score += 3;
    markers.push("module cache");
  } else if (candidate.c != null) {
    return reject("invalid module cache", score, markers);
  }

  if (typeof candidate.e === "function") {
    score += 2;
    markers.push("chunk ensure");
  }

  if (typeof candidate.d === "function") {
    score += 2;
    markers.push("export definition helper");
  }

  if (typeof candidate.p === "string") {
    score += 1;
    markers.push("public path");
  }

  if (typeof candidate.u === "function") {
    score += 1;
    markers.push("chunk filename helper");
  }

  if (typeof candidate.j === "string" || typeof candidate.id === "string") {
    score += 1;
    markers.push("runtime id");
  }

  if (Array.isArray(candidate.O)) {
    score += 1;
    markers.push("on chunks loaded");
  }

  const acceptedByCaller = context.acceptRuntime?.(context) === true;
  if (acceptedByCaller) {
    return {
      accepted: true,
      acceptedByCaller: true,
      markers,
      score
    };
  }

  const threshold = thresholdForMode(context.mode ?? "default");
  if (score < threshold) {
    return reject("score below threshold", score, markers);
  }

  return {
    accepted: true,
    markers,
    score
  };
}

function captureRuntime(
  candidate: unknown,
  method: CaptureMethod,
  options: CaptureControllerInternal["options"]
) {
  const factoryMap = isObjectLike(candidate) ? candidate[options.property] : undefined;
  const result = evaluateRuntimeCandidate({
    ...("acceptEmptyFactoryMap" in options
      ? { acceptEmptyFactoryMap: options.acceptEmptyFactoryMap }
      : {}),
    ...(options.acceptRuntime != null ? { acceptRuntime: options.acceptRuntime } : {}),
    candidate,
    factoryMap,
    method,
    mode: options.mode,
    ...(options.rejectRuntime != null ? { rejectRuntime: options.rejectRuntime } : {})
  });

  if (!result.accepted) {
    report(options, {
      event: "runtime candidate rejected",
      method,
      ...(result.reason != null ? { reason: result.reason } : {}),
      severity: "warn"
    });
    return;
  }

  const handle = options.registry.registerRuntime(candidate as SyntheticWebpackRequire, {
    metadata: {
      ...(options.metadata ?? {}),
      acceptedByCaller: result.acceptedByCaller === true,
      captureMethod: method,
      markers: result.markers,
      score: result.score
    }
  });
  options.capturedRuntimeIds.add(handle.id);
  report(options, {
    event: "runtime registered",
    method,
    runtimeId: handle.id,
    severity: "info"
  });
}

function reject(reason: string, score: number, markers: string[]): RuntimeAcceptanceResult {
  return {
    accepted: false,
    markers,
    reason,
    score
  };
}

function report(options: Pick<CaptureOptions, "diagnostics">, diagnostic: CaptureDiagnostic) {
  options.diagnostics?.push(diagnostic);
}

function thresholdForMode(mode: CaptureMode) {
  if (mode === "loose") {
    return 3;
  }

  if (mode === "strict") {
    return 7;
  }

  return 5;
}

function descriptorMatches(
  current: PropertyDescriptor | undefined,
  expected: PropertyDescriptor
) {
  return current?.get === expected.get && current?.set === expected.set;
}

function isObjectLike(value: unknown): value is Record<PropertyKey, any> {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}
