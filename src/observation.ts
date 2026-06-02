import type { RuntimeHandle } from "./runtime-registry.js";
import type { SyntheticModuleFactory, SyntheticModuleRecord } from "./test-runtime.js";

export type FactoryRecord = {
  moduleId: PropertyKey;
  originalFactory: SyntheticModuleFactory;
  observedFactory: SyntheticModuleFactory;
};

export type ObservationDiagnostic = {
  event:
    | "factory execution error"
    | "factory execution listener error"
    | "factory registered"
    | "factory wrapped"
    | "module executed"
    | "module listener error"
    | "module export getter error"
    | "unsafe export ignored"
    | "unsafe export mutation";
  moduleId: PropertyKey;
  runtimeId: string;
  severity: "info" | "warn";
  reason?: string;
  exportKey?: PropertyKey;
};

export type ModuleExecutionEvent = {
  moduleId: PropertyKey;
  exports: unknown;
  candidates: unknown[];
};

export type ObserveRuntimeFactoriesOptions = {
  onFactory?: (record: FactoryRecord) => void;
  onFactoryExecuted?: (record: FactoryRecord) => void;
  onModule?: (event: ModuleExecutionEvent) => void;
  diagnostics?: Array<ObservationDiagnostic | Record<string, unknown>>;
  unsafeExportMutation?: boolean;
};

export type FactoryObservation = {
  dispose: () => { limitations: string[] };
  getFactoryRecord: (moduleId: PropertyKey) => FactoryRecord | undefined;
};

type ObservationState = {
  records: Map<PropertyKey, FactoryRecord>;
  subscribers: ObserveRuntimeFactoriesOptions[];
};

const OBSERVED = Symbol("Bunook.observedFactory");
const states = new WeakMap<RuntimeHandle, ObservationState>();

export function observeRuntimeFactories(
  runtime: RuntimeHandle,
  options: ObserveRuntimeFactoriesOptions = {}
): FactoryObservation {
  const observeFactory = (state: ObservationState, moduleId: PropertyKey, factory: SyntheticModuleFactory) => {
    const existingRecord = getObservedRecord(factory);
    if (existingRecord != null) {
      state.records.set(moduleId, existingRecord);
      return existingRecord.observedFactory;
    }

    const record: FactoryRecord = {
      moduleId,
      originalFactory: factory,
      observedFactory: undefined as unknown as SyntheticModuleFactory
    };

    const observedFactory = function observedFactory(this: unknown, ...args: Parameters<SyntheticModuleFactory>) {
      let result: unknown;
      try {
        result = record.originalFactory.apply(this, args);
      } catch (error) {
        for (const subscriber of state.subscribers) {
          subscriber.diagnostics?.push({
            event: "factory execution error",
            moduleId,
            runtimeId: runtime.id,
            severity: "warn",
            reason: error instanceof Error ? error.message : String(error)
          });
        }
        throw error;
      }
      notifyModuleExecution(runtime, state, args[0], moduleId);
      notifyFactoryExecuted(runtime, state, record);
      return result;
    } as SyntheticModuleFactory;

    Object.defineProperty(observedFactory, "toString", {
      configurable: true,
      value() {
        return record.originalFactory.toString();
      }
    });

    Object.defineProperty(observedFactory, OBSERVED, {
      configurable: false,
      enumerable: false,
      value: record
    });

    record.observedFactory = observedFactory;
    state.records.set(moduleId, record);
    for (const subscriber of state.subscribers) {
      subscriber.diagnostics?.push({
        event: "factory registered",
        moduleId,
        runtimeId: runtime.id,
        severity: "info"
      });
      subscriber.diagnostics?.push({
        event: "factory wrapped",
        moduleId,
        runtimeId: runtime.id,
        severity: "info"
      });
      subscriber.onFactory?.(record);
    }

    return observedFactory;
  };

  const scanFactoryMap = (state: ObservationState) => {
    for (const moduleId of Reflect.ownKeys(runtime.factoryMap)) {
      const factory = runtime.factoryMap[moduleId];
      if (factory != null && state.records.get(moduleId)?.observedFactory !== factory) {
        runtime.factoryMap[moduleId] = observeFactory(state, moduleId, factory);
      }
    }
  };

  const existing = states.get(runtime);
  if (existing != null) {
    existing.subscribers.push(options);
    scanFactoryMap(existing);
    for (const record of existing.records.values()) {
      options.onFactory?.(record);
    }

    return {
      dispose() {
        removeSubscriber(existing, options);
        return disposalLimitations();
      },
      getFactoryRecord(moduleId) {
        return existing.records.get(moduleId);
      }
    };
  }

  const state: ObservationState = {
    records: new Map(),
    subscribers: [options]
  };
  states.set(runtime, state);

  for (const moduleId of Reflect.ownKeys(runtime.factoryMap)) {
    const factory = runtime.factoryMap[moduleId];
    if (factory != null) {
      runtime.factoryMap[moduleId] = observeFactory(state, moduleId, factory);
    }
  }

  const observedMap = new Proxy(runtime.factoryMap, {
    set(target, property, value, receiver) {
      if (typeof value === "function") {
        return Reflect.set(target, property, observeFactory(state, property, value), receiver);
      }

      return Reflect.set(target, property, value, receiver);
    }
  });

  runtime.require.m = observedMap;
  runtime.factoryMap = observedMap;

  return {
    dispose() {
      removeSubscriber(state, options);
      return disposalLimitations();
    },
    getFactoryRecord(moduleId) {
      return state.records.get(moduleId);
    }
  };
}

function removeSubscriber(state: ObservationState, options: ObserveRuntimeFactoriesOptions) {
  const index = state.subscribers.indexOf(options);
  if (index !== -1) {
    state.subscribers.splice(index, 1);
  }
}

function disposalLimitations() {
  return {
    limitations: ["factory wrappers remain installed"]
  };
}

function notifyFactoryExecuted(
  runtime: RuntimeHandle,
  state: ObservationState,
  record: FactoryRecord
) {
  for (const subscriber of state.subscribers) {
    try {
      subscriber.onFactoryExecuted?.(record);
    } catch (error) {
      subscriber.diagnostics?.push({
        event: "factory execution listener error",
        moduleId: record.moduleId,
        runtimeId: runtime.id,
        severity: "warn",
        reason: error instanceof Error ? error.message : String(error)
      });
    }
  }
}

function notifyModuleExecution(
  runtime: RuntimeHandle,
  state: ObservationState,
  module: SyntheticModuleRecord,
  fallbackModuleId: PropertyKey
) {
  const moduleId = module.id ?? fallbackModuleId;
  const exports = module.exports;
  if (exports == null || isUnsafeValue(exports)) {
    return;
  }
  runtime.moduleCache[moduleId] = {
    ...module,
    id: moduleId,
    exports,
    loaded: module.loaded !== false
  };

  const candidates = collectCandidates(runtime, state, moduleId, exports);
  if (candidates.length === 0) {
    return;
  }

  for (const subscriber of state.subscribers) {
    subscriber.diagnostics?.push({
      event: "module executed",
      moduleId,
      runtimeId: runtime.id,
      severity: "info"
    });
    try {
      subscriber.onModule?.({
        moduleId,
        exports,
        candidates
      });
    } catch (error) {
      subscriber.diagnostics?.push({
        event: "module listener error",
        moduleId,
        runtimeId: runtime.id,
        severity: "warn",
        reason: error instanceof Error ? error.message : String(error)
      });
    }
  }
}

function collectCandidates(
  runtime: RuntimeHandle,
  state: ObservationState,
  moduleId: PropertyKey,
  exports: unknown
) {
  const candidates: unknown[] = [exports];

  if (!isObjectLike(exports)) {
    return candidates;
  }

  for (const key of Object.keys(exports)) {
    let value: unknown;
    try {
      value = exports[key];
    } catch (error) {
      for (const subscriber of state.subscribers) {
        subscriber.diagnostics?.push({
          event: "module export getter error",
          exportKey: key,
          moduleId,
          runtimeId: runtime.id,
          severity: "warn",
          reason: error instanceof Error ? error.message : String(error)
        });
      }
      if (state.subscribers.some(subscriber => subscriber.unsafeExportMutation)) {
        makeNonEnumerable(runtime, state, moduleId, exports, key);
      }
      continue;
    }

    if (isUnsafeValue(value)) {
      reportUnsafeIgnored(runtime, state, moduleId, key);
      if (state.subscribers.some(subscriber => subscriber.unsafeExportMutation)) {
        makeNonEnumerable(runtime, state, moduleId, exports, key);
      }
      continue;
    }

    if (value != null) {
      candidates.push(value);
    }
  }

  return candidates;
}

function getObservedRecord(factory: SyntheticModuleFactory): FactoryRecord | undefined {
  return (factory as SyntheticModuleFactory & { [OBSERVED]?: FactoryRecord })[OBSERVED];
}

function makeNonEnumerable(
  runtime: RuntimeHandle,
  state: ObservationState,
  moduleId: PropertyKey,
  target: Record<PropertyKey, unknown>,
  key: PropertyKey
) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  if (descriptor == null || descriptor.configurable === false) {
    return;
  }

  Object.defineProperty(target, key, {
    ...descriptor,
    enumerable: false
  });
  for (const subscriber of state.subscribers) {
    subscriber.diagnostics?.push({
      event: "unsafe export mutation",
      exportKey: key,
      moduleId,
      runtimeId: runtime.id,
      severity: "warn",
      reason: "made non-enumerable"
    });
  }
}

function reportUnsafeIgnored(
  runtime: RuntimeHandle,
  state: ObservationState,
  moduleId: PropertyKey,
  key: PropertyKey
) {
  for (const subscriber of state.subscribers) {
    subscriber.diagnostics?.push({
      event: "unsafe export ignored",
      exportKey: key,
      moduleId,
      runtimeId: runtime.id,
      severity: "warn",
      reason: "unsafe export value"
    });
  }
}

function isUnsafeValue(value: unknown) {
  if (value == null) {
    return true;
  }

  if (value === globalThis) {
    return true;
  }

  if (ArrayBuffer.isView(value)) {
    return true;
  }

  if (isDocumentLike(value)) {
    return true;
  }

  if (isArbitraryProxyLike(value)) {
    return true;
  }

  return false;
}

function isObjectLike(value: unknown): value is Record<PropertyKey, any> {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}

function isDocumentLike(value: unknown) {
  if (!isObjectLike(value)) {
    return false;
  }

  return value.nodeType === 9 && isObjectLike(value.documentElement);
}

function isArbitraryProxyLike(value: unknown) {
  if (!isObjectLike(value)) {
    return false;
  }

  const unlikelyKey = "__bunook_unlikely_probe_key__";
  try {
    return unlikelyKey in value && value[unlikelyKey] !== undefined;
  } catch {
    return true;
  }
}
