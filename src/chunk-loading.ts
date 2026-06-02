import type { RuntimeHandle } from "./runtime-registry.js";
import type { SourceMatcher } from "./filters.js";
import { searchFactories } from "./factory-search.js";

export type ChunkId = PropertyKey;

export type ChunkLoadingDiagnostic = {
  event:
    | "chunk ensure aborted"
    | "chunk ensure failed"
    | "chunk ensure started"
    | "chunk ensure timeout"
    | "chunk entry missing"
    | "source chunk pattern unmatched"
    | "source entry pattern unmatched"
    | "source factory missing";
  runtimeId: string;
  severity: "error" | "info";
  reason: string;
  chunkId?: ChunkId;
  moduleId?: PropertyKey;
};

export type ChunkLoadingOptions = {
  diagnostics?: ChunkLoadingDiagnostic[];
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type LoadChunksResult = {
  chunkIds: ChunkId[];
  runtimeId: string;
};

export type LoadChunkEntryResult = LoadChunksResult & {
  entryModuleId: PropertyKey;
  exports: unknown;
};

export type SourceDerivedChunkEntryOptions = ChunkLoadingOptions & {
  sourceMatcher: SourceMatcher;
  chunkPattern: RegExp;
  entryPattern: RegExp;
  parseChunkIds?: (match: RegExpMatchArray) => ChunkId[];
  parseEntryModuleId?: (match: RegExpMatchArray) => PropertyKey;
};

export type SourceDerivedChunkEntryResult = LoadChunkEntryResult & {
  sourceModuleId: PropertyKey;
};

export async function loadChunks(
  runtime: RuntimeHandle,
  chunkIds: ChunkId[],
  options: ChunkLoadingOptions = {}
): Promise<LoadChunksResult> {
  if (typeof runtime.require.e !== "function") {
    throw new Error("Runtime does not expose a chunk ensure function");
  }

  await Promise.all(
    chunkIds.map(chunkId =>
      ensureChunk(runtime, chunkId, options)
    )
  );

  return {
    chunkIds: [...chunkIds],
    runtimeId: runtime.id
  };
}

export async function loadChunkEntry(
  runtime: RuntimeHandle,
  chunkIds: ChunkId[],
  entryModuleId: PropertyKey,
  options: ChunkLoadingOptions = {}
): Promise<LoadChunkEntryResult> {
  await loadChunks(runtime, chunkIds, options);

  if (runtime.factoryMap[entryModuleId] == null) {
    options.diagnostics?.push({
      event: "chunk entry missing",
      moduleId: entryModuleId,
      runtimeId: runtime.id,
      severity: "error",
      reason: "entry factory missing"
    });
    throw new Error(`Chunk entry module not found: ${String(entryModuleId)}`);
  }

  return {
    chunkIds: [...chunkIds],
    entryModuleId,
    exports: runtime.require(entryModuleId),
    runtimeId: runtime.id
  };
}

export async function loadSourceDerivedChunkEntry(
  runtime: RuntimeHandle,
  options: SourceDerivedChunkEntryOptions
): Promise<SourceDerivedChunkEntryResult> {
  const factoryMatch = searchFactories(runtime, [options.sourceMatcher])[0];
  if (factoryMatch == null) {
    options.diagnostics?.push({
      event: "source factory missing",
      runtimeId: runtime.id,
      severity: "error",
      reason: "source factory missing"
    });
    throw new Error("Source-derived factory not found");
  }

  const source = factoryMatch.factory.toString();
  const chunkMatch = matchWithReset(options.chunkPattern, source);
  if (chunkMatch == null) {
    options.diagnostics?.push({
      event: "source chunk pattern unmatched",
      moduleId: factoryMatch.moduleId,
      runtimeId: runtime.id,
      severity: "error",
      reason: "chunk pattern unmatched"
    });
    throw new Error("Source-derived chunk pattern did not match");
  }

  const entryMatch = matchWithReset(options.entryPattern, source);
  if (entryMatch == null) {
    options.diagnostics?.push({
      event: "source entry pattern unmatched",
      moduleId: factoryMatch.moduleId,
      runtimeId: runtime.id,
      severity: "error",
      reason: "entry pattern unmatched"
    });
    throw new Error("Source-derived entry pattern did not match");
  }

  const chunkIds = options.parseChunkIds?.(chunkMatch) ?? firstCaptureAsList(chunkMatch);
  const entryModuleId = options.parseEntryModuleId?.(entryMatch) ?? entryMatch[1];
  if (chunkIds.some(chunkId => chunkId == null) || entryModuleId == null) {
    throw new Error("Source-derived chunk pattern did not match");
  }

  const result = await loadChunkEntry(runtime, chunkIds, entryModuleId, options);
  return {
    ...result,
    sourceModuleId: factoryMatch.moduleId
  };
}

function ensureChunk(
  runtime: RuntimeHandle,
  chunkId: ChunkId,
  options: ChunkLoadingOptions
) {
  options.diagnostics?.push({
    event: "chunk ensure started",
    chunkId,
    runtimeId: runtime.id,
    severity: "info",
    reason: "started"
  });
  const ensurePromise = runtime.require.e?.(chunkId);
  if (ensurePromise == null) {
    return Promise.reject(new Error("Runtime does not expose a chunk ensure function"));
  }

  return withGuards(runtime, chunkId, ensurePromise, options).catch(error => {
    const reason = error instanceof Error ? error.message : String(error);
    if (reason !== "Chunk loading timed out" && reason !== "Chunk loading aborted") {
      options.diagnostics?.push({
        event: "chunk ensure failed",
        chunkId,
        runtimeId: runtime.id,
        severity: "error",
        reason
      });
    }

    throw error;
  });
}

function withGuards<T>(
  runtime: RuntimeHandle,
  chunkId: ChunkId,
  promise: Promise<T>,
  options: ChunkLoadingOptions
): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timeoutId != null) {
        clearTimeout(timeoutId);
      }
      options.signal?.removeEventListener("abort", onAbort);
    };

    const settle = (callback: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      callback();
    };

    const onAbort = () => {
      options.diagnostics?.push({
        event: "chunk ensure aborted",
        chunkId,
        runtimeId: runtime.id,
        severity: "error",
        reason: "aborted"
      });
      settle(() => reject(new Error("Chunk loading aborted")));
    };

    if (options.signal?.aborted) {
      onAbort();
      return;
    }

    options.signal?.addEventListener("abort", onAbort, { once: true });

    if (options.timeoutMs != null) {
      timeoutId = setTimeout(() => {
        options.diagnostics?.push({
          event: "chunk ensure timeout",
          chunkId,
          runtimeId: runtime.id,
          severity: "error",
          reason: "timeout"
        });
        settle(() => reject(new Error("Chunk loading timed out")));
      }, options.timeoutMs);
    }

    promise.then(
      value => settle(() => resolve(value)),
      error => settle(() => reject(error))
    );
  });
}

function matchWithReset(pattern: RegExp, source: string) {
  pattern.lastIndex = 0;
  const match = source.match(pattern);
  pattern.lastIndex = 0;
  return match;
}

function firstCaptureAsList(match: RegExpMatchArray): ChunkId[] {
  return match[1] == null ? [] : [match[1]];
}
