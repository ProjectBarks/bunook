import { installCapture, type CaptureController, type CaptureOptions } from "./capture.js";
import { loadChunkEntry, loadChunks, type ChunkId, type ChunkLoadingOptions } from "./chunk-loading.js";
import { find, findAll, findBulk, findOrThrow, findWithMeta, type SearchOptions, type SearchPredicate } from "./search.js";
import { createRuntimeRegistry, type RuntimeHandle, type RuntimeRegistry, type RuntimeSelector } from "./runtime-registry.js";
import type { SyntheticWebpackRequire } from "./test-runtime.js";
import { waitFor, waitForWithMeta, type WaitForInput, type WaitForOptions } from "./wait-for.js";

export type CreateBunookOptions = {
  capture?: false | CaptureOptions;
  registry?: RuntimeRegistry;
  runtime?: RuntimeHandle | SyntheticWebpackRequire;
  selector?: RuntimeSelector;
};

export type WaitForRuntimeOptions = {
  selector?: RuntimeSelector;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type BunookSession = {
  capture: CaptureController | undefined;
  registry: RuntimeRegistry;
  waitForRuntime: (options?: WaitForRuntimeOptions) => Promise<RuntimeHandle>;
  getRuntime: (selector?: RuntimeSelector) => RuntimeHandle | undefined;
  find: (predicate: SearchPredicate, options?: SearchOptions) => unknown | null;
  findOrThrow: <T = unknown>(predicate: SearchPredicate, options?: SearchOptions) => T;
  findWithMeta: (predicate: SearchPredicate, options?: SearchOptions) => ReturnType<typeof findWithMeta>;
  findAll: (predicate: SearchPredicate, options?: SearchOptions) => unknown[];
  findBulk: (predicates: SearchPredicate[], options?: SearchOptions) => unknown[];
  waitFor: (input: WaitForInput, options?: WaitForOptions) => Promise<unknown>;
  waitForWithMeta: (input: WaitForInput, options?: WaitForOptions) => ReturnType<typeof waitForWithMeta>;
  load: (chunkIds: ChunkId[], options?: ChunkLoadingOptions) => ReturnType<typeof loadChunks>;
  loadEntry: (chunkIds: ChunkId[], entryModuleId: PropertyKey, options?: ChunkLoadingOptions) => Promise<unknown>;
  dispose: () => void;
};

export function createBunook(options: CreateBunookOptions = {}): BunookSession {
  const registry = options.registry ?? createRuntimeRegistry();
  const capture = options.capture === false
    ? undefined
    : installCapture({
      ...(options.capture ?? {}),
      registry
    });

  if (options.runtime != null) {
    const runtime = isRuntimeHandle(options.runtime) ? options.runtime.require : options.runtime;
    registry.registerRuntime(runtime, { metadata: { source: "manual" } });
  }

  const getRuntime = (selector = options.selector) => {
    if (selector != null) {
      return registry.select(selector);
    }

    return registry.getActive();
  };

  const requireRuntime = (selector?: RuntimeSelector) => {
    const runtime = getRuntime(selector);
    if (runtime == null || runtime.disposed) {
      throw new Error("bunook: no runtime is available");
    }

    return runtime;
  };

  const session: BunookSession = {
    capture,
    registry,
    waitForRuntime(waitOptions = {}) {
      const existing = getRuntime(waitOptions.selector);
      if (existing != null && !existing.disposed) {
        return Promise.resolve(existing);
      }

      return new Promise((resolve, reject) => {
        let timeout: ReturnType<typeof setTimeout> | undefined;
        const cleanup = registry.subscribe(handle => {
          const selector = waitOptions.selector ?? options.selector;
          const selected = selector == null ? handle : registry.select(selector);
          if (selected == null || selected.disposed) {
            return;
          }

          if (timeout != null) {
            clearTimeout(timeout);
          }
          waitOptions.signal?.removeEventListener("abort", abort);
          unsubscribe();
          resolve(selected);
        });

        const unsubscribe = cleanup;
        const abort = () => {
          if (timeout != null) {
            clearTimeout(timeout);
          }
          unsubscribe();
          reject(new Error("bunook: waitForRuntime aborted"));
        };

        if (waitOptions.signal?.aborted) {
          abort();
          return;
        }

        waitOptions.signal?.addEventListener("abort", abort, { once: true });
        if (waitOptions.timeoutMs != null) {
          timeout = setTimeout(() => {
            waitOptions.signal?.removeEventListener("abort", abort);
            unsubscribe();
            reject(new Error("bunook: waitForRuntime timed out"));
          }, waitOptions.timeoutMs);
        }
      });
    },
    getRuntime,
    find(predicate, searchOptions) {
      return find(requireRuntime(), predicate, searchOptions);
    },
    findOrThrow(predicate, searchOptions) {
      return findOrThrow(requireRuntime(), predicate, searchOptions);
    },
    findWithMeta(predicate, searchOptions) {
      return findWithMeta(requireRuntime(), predicate, searchOptions);
    },
    findAll(predicate, searchOptions) {
      return findAll(requireRuntime(), predicate, searchOptions);
    },
    findBulk(predicates, searchOptions) {
      return findBulk(requireRuntime(), predicates, searchOptions);
    },
    waitFor(input, waitOptions) {
      return waitFor(requireRuntime(), input, waitOptions);
    },
    waitForWithMeta(input, waitOptions) {
      return waitForWithMeta(requireRuntime(), input, waitOptions);
    },
    load(chunkIds, loadOptions) {
      return loadChunks(requireRuntime(), chunkIds, loadOptions);
    },
    async loadEntry(chunkIds, entryModuleId, loadOptions) {
      const result = await loadChunkEntry(requireRuntime(), chunkIds, entryModuleId, loadOptions);
      return result.exports;
    },
    dispose() {
      capture?.dispose();
    }
  };

  return session;
}

function isRuntimeHandle(value: RuntimeHandle | SyntheticWebpackRequire): value is RuntimeHandle {
  return typeof value === "object" && "require" in value && "factoryMap" in value;
}
