import type { RuntimeHandle } from "./runtime-registry.js";
import { Filters } from "./filters.js";
import { observeRuntimeFactories } from "./observation.js";
import type { FilterFn } from "./filters.js";

export type WaitForInput = string | string[] | FilterFn;

export type WaitForMatch = {
  moduleId: PropertyKey;
  value: unknown;
};

export type WaitForDiagnostic = {
  event:
    | "wait subscription fired"
    | "wait subscription registered"
    | "waitFor predicate error"
    | "waitFor callback error";
  moduleId?: PropertyKey;
  runtimeId: string;
  severity: "info" | "warn";
  reason?: string;
};

export type WaitForOptions = {
  callback?: (match: WaitForMatch) => void;
  diagnostics?: Array<WaitForDiagnostic | Record<string, unknown>>;
  persistent?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export function waitFor(
  runtime: RuntimeHandle,
  input: WaitForInput,
  options: WaitForOptions = {}
): Promise<unknown> {
  return waitForWithMeta(runtime, input, options).then(match => match.value);
}

export function waitForWithMeta(
  runtime: RuntimeHandle,
  input: WaitForInput,
  options: WaitForOptions = {}
): Promise<WaitForMatch> {
  const predicate = normalizeInput(input);
  let active = true;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let resolveMatch: (match: WaitForMatch) => void;
  let rejectMatch: (error: Error) => void;

  const promise = new Promise<WaitForMatch>((resolve, reject) => {
    resolveMatch = resolve;
    rejectMatch = reject;
  });

  const cleanup = () => {
    active = false;
    if (timeout != null) {
      clearTimeout(timeout);
    }
    options.signal?.removeEventListener("abort", abort);
  };

  const settle = (match: WaitForMatch) => {
    options.diagnostics?.push({
      event: "wait subscription fired",
      moduleId: match.moduleId,
      runtimeId: runtime.id,
      severity: "info"
    });
    invokeCallback(runtime, options, match);
    if (!options.persistent) {
      cleanup();
    }
    resolveMatch(match);
  };

  const abort = () => {
    cleanup();
    rejectMatch(new Error("Bunook waitFor aborted"));
  };

  if (options.signal?.aborted) {
    abort();
    return promise;
  }

  options.signal?.addEventListener("abort", abort, { once: true });

  if (options.timeoutMs != null) {
    timeout = setTimeout(() => {
      cleanup();
      rejectMatch(new Error("Bunook waitFor timed out"));
    }, options.timeoutMs);
  }

  options.diagnostics?.push({
    event: "wait subscription registered",
    runtimeId: runtime.id,
    severity: "info"
  });

  const existing = findExisting(runtime, predicate, options);
  if (existing != null) {
    settle(existing);
    return promise;
  }

  observeRuntimeFactories(runtime, {
    ...(options.diagnostics != null ? { diagnostics: options.diagnostics } : {}),
    onModule(event) {
      if (!active && !options.persistent) {
        return;
      }

      const match = findInCandidates(runtime, event.moduleId, event.candidates, predicate, options);
      if (match != null) {
        settle(match);
      }
    }
  });

  return promise;
}

function normalizeInput(input: WaitForInput): FilterFn {
  if (typeof input === "string") {
    return Filters.props(input);
  }

  if (Array.isArray(input)) {
    return Filters.props(...input);
  }

  return input;
}

function findExisting(
  runtime: RuntimeHandle,
  predicate: FilterFn,
  options: WaitForOptions
): WaitForMatch | null {
  const moduleCache = runtime.require.c ?? runtime.moduleCache;
  for (const moduleId of Reflect.ownKeys(moduleCache)) {
    const module = moduleCache[moduleId];
    if (module == null || module.loaded === false || module.exports == null) {
      continue;
    }

    const candidates = collectCandidates(module.exports);
    const match = findInCandidates(runtime, moduleId, candidates, predicate, options);
    if (match != null) {
      return match;
    }
  }

  return null;
}

function findInCandidates(
  runtime: RuntimeHandle,
  moduleId: PropertyKey,
  candidates: unknown[],
  predicate: FilterFn,
  options: WaitForOptions
): WaitForMatch | null {
  for (const candidate of candidates) {
    let matched = false;
    try {
      matched = predicate(candidate);
    } catch (error) {
      options.diagnostics?.push({
        event: "waitFor predicate error",
        moduleId,
        runtimeId: runtime.id,
        severity: "warn",
        reason: error instanceof Error ? error.message : String(error)
      });
      continue;
    }

    if (matched) {
      return { moduleId, value: candidate };
    }
  }

  return null;
}

function collectCandidates(exports: unknown) {
  const candidates = [exports];

  if (!isObjectLike(exports)) {
    return candidates;
  }

  for (const key of Object.keys(exports)) {
    const value = exports[key];
    if (value != null) {
      candidates.push(value);
    }
  }

  return candidates;
}

function invokeCallback(runtime: RuntimeHandle, options: WaitForOptions, match: WaitForMatch) {
  try {
    options.callback?.(match);
  } catch (error) {
    options.diagnostics?.push({
      event: "waitFor callback error",
      moduleId: match.moduleId,
      runtimeId: runtime.id,
      severity: "warn",
      reason: error instanceof Error ? error.message : String(error)
    });
  }
}

function isObjectLike(value: unknown): value is Record<PropertyKey, any> {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}
