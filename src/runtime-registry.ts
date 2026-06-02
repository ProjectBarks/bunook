import type { SyntheticWebpackRequire } from "./test-runtime.js";

export type RuntimeHandle = {
  id: string;
  require: SyntheticWebpackRequire;
  factoryMap: SyntheticWebpackRequire["m"];
  moduleCache: SyntheticWebpackRequire["c"];
  metadata: Record<string, unknown>;
  registrationOrder: number;
  disposed: boolean;
};

export type RuntimeSelector = {
  id?: string;
  predicate?: (handle: RuntimeHandle) => boolean;
};

export type RegisterRuntimeOptions = {
  metadata?: Record<string, unknown>;
};

export type RuntimeRegistry = {
  registerRuntime: (
    require: SyntheticWebpackRequire,
    options?: RegisterRuntimeOptions
  ) => RuntimeHandle;
  getAll: () => RuntimeHandle[];
  getActive: () => RuntimeHandle | undefined;
  select: (selector: RuntimeSelector) => RuntimeHandle | undefined;
  disposeRuntime: (id: string) => RuntimeHandle | undefined;
};

export function createRuntimeRegistry(): RuntimeRegistry {
  const handles: RuntimeHandle[] = [];
  let nextId = 0;
  let active: RuntimeHandle | undefined;

  return {
    registerRuntime(require, options = {}) {
      const handle: RuntimeHandle = {
        id: `runtime-${nextId}`,
        require,
        factoryMap: require.m,
        moduleCache: require.c ?? {},
        metadata: { ...(options.metadata ?? {}) },
        registrationOrder: nextId,
        disposed: false
      };

      nextId += 1;
      handles.push(handle);
      active = handle;
      return handle;
    },

    getAll() {
      return [...handles];
    },

    getActive() {
      return active;
    },

    select(selector) {
      if (selector.id != null) {
        return handles.find(handle => handle.id === selector.id);
      }

      if (selector.predicate != null) {
        return handles.find(selector.predicate);
      }

      return undefined;
    },

    disposeRuntime(id) {
      const handle = handles.find(candidate => candidate.id === id);
      if (handle != null) {
        handle.disposed = true;
      }

      return handle;
    }
  };
}
