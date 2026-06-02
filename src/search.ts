import type { RuntimeHandle } from "./runtime-registry.js";

export type SearchPredicate = (candidate: any) => boolean;

export type SearchDiagnostic = {
  event: "search miss";
  method: "find" | "findBulk" | "findWithMeta";
  runtimeId: string;
  severity: "warn";
  missingIndexes?: number[];
};

export type SearchOptions = {
  topLevelOnly?: boolean;
  includeMetadata?: boolean;
  strict?: boolean;
  diagnostics?: SearchDiagnostic[];
  onVisitModule?: (moduleId: PropertyKey) => void;
};

export type SearchMatch = {
  moduleId: PropertyKey;
  value: any;
};

export function find(
  runtime: RuntimeHandle,
  predicate: SearchPredicate,
  options: SearchOptions = {}
): unknown | null {
  return findWithMeta(runtime, predicate, options)?.value ?? null;
}

export function findWithMeta(
  runtime: RuntimeHandle,
  predicate: SearchPredicate,
  options: SearchOptions = {}
): SearchMatch | null {
  for (const candidate of iterateCandidates(runtime, options)) {
    if (predicate(candidate.value)) {
      return { moduleId: candidate.moduleId, value: candidate.value };
    }
  }

  reportFindMiss(runtime, options);
  return null;
}

export function findOrThrow<T = unknown>(
  runtime: RuntimeHandle,
  predicate: SearchPredicate,
  options: SearchOptions = {}
): T {
  const result = find(runtime, predicate, options);
  if (result == null) {
    throw new Error("bunook: no module matched the provided filter");
  }

  return result as T;
}

export function findAll(
  runtime: RuntimeHandle,
  predicate: SearchPredicate,
  options: SearchOptions = {}
): unknown[] {
  const results: unknown[] = [];

  for (const candidate of iterateCandidates(runtime, options)) {
    if (predicate(candidate.value)) {
      results.push(candidate.value);
    }
  }

  return results;
}

export function findBulk(
  runtime: RuntimeHandle,
  predicates: SearchPredicate[],
  options: SearchOptions = {}
): unknown[] {
  const results = Array<unknown>(predicates.length).fill(null);
  const pending = new Set(predicates.map((_, index) => index));

  for (const candidate of iterateCandidates(runtime, options)) {
    for (const index of [...pending]) {
      const predicate = predicates[index];
      if (predicate?.(candidate.value)) {
        results[index] = candidate.value;
        pending.delete(index);
      }
    }

    if (pending.size === 0) {
      break;
    }
  }

  if (pending.size > 0) {
    options.diagnostics?.push({
      event: "search miss",
      method: "findBulk",
      runtimeId: runtime.id,
      severity: "warn",
      missingIndexes: [...pending]
    });
  }

  return results;
}

function* iterateCandidates(runtime: RuntimeHandle, options: SearchOptions) {
  const moduleCache = runtime.require.c ?? runtime.moduleCache;
  for (const moduleId of Reflect.ownKeys(moduleCache)) {
    const module = moduleCache[moduleId];

    if (module == null || module.loaded === false || module.exports == null) {
      continue;
    }

    options.onVisitModule?.(moduleId);
    yield { moduleId, value: module.exports };

    if (options.topLevelOnly || !isObjectLike(module.exports)) {
      continue;
    }

    for (const key of Object.keys(module.exports)) {
      const nested = module.exports[key];
      if (nested != null) {
        yield { moduleId, value: nested };
      }
    }
  }
}

function reportFindMiss(runtime: RuntimeHandle, options: SearchOptions) {
  options.diagnostics?.push({
    event: "search miss",
    method: "find",
    runtimeId: runtime.id,
    severity: "warn"
  });

  if (options.strict) {
    throw new Error("Bunook search miss: find");
  }
}

function isObjectLike(value: unknown): value is Record<string, unknown> {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}
