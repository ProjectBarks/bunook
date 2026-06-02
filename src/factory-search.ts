import type { RuntimeHandle } from "./runtime-registry.js";
import type { SourceMatcher } from "./filters.js";
import type { SyntheticModuleFactory } from "./test-runtime.js";

export type FactorySearchDiagnostic = {
  event: "factory source access failed";
  moduleId: PropertyKey;
  runtimeId: string;
  severity: "warn";
  reason: string;
};

export type FactorySearchOptions = {
  diagnostics?: Array<FactorySearchDiagnostic | Record<string, unknown>>;
};

export type FactorySearchResult = {
  moduleId: PropertyKey;
  factory: SyntheticModuleFactory;
};

export function searchFactories(
  runtime: RuntimeHandle,
  matchers: SourceMatcher[],
  options: FactorySearchOptions = {}
): FactorySearchResult[] {
  const results: FactorySearchResult[] = [];

  for (const moduleId of Reflect.ownKeys(runtime.factoryMap)) {
    const factory = runtime.factoryMap[moduleId];
    if (factory == null) {
      continue;
    }

    let source: string;
    try {
      source = factory.toString();
    } catch (error) {
      options.diagnostics?.push({
        event: "factory source access failed",
        moduleId,
        runtimeId: runtime.id,
        severity: "warn",
        reason: error instanceof Error ? error.message : String(error)
      });
      continue;
    }

    if (sourceMatches(source, matchers)) {
      results.push({ moduleId, factory });
    }
  }

  return results;
}

export function findFactoryId(
  runtime: RuntimeHandle,
  matchers: SourceMatcher[],
  options: FactorySearchOptions = {}
): PropertyKey | null {
  return searchFactories(runtime, matchers, options)[0]?.moduleId ?? null;
}

export function findFactory(
  runtime: RuntimeHandle,
  matchers: SourceMatcher[],
  options: FactorySearchOptions = {}
): SyntheticModuleFactory | null {
  return searchFactories(runtime, matchers, options)[0]?.factory ?? null;
}

function sourceMatches(source: string, matchers: SourceMatcher[]) {
  return matchers.every(matcher => {
    if (typeof matcher === "string") {
      return source.includes(matcher);
    }

    if (matcher.global || matcher.sticky) {
      matcher.lastIndex = 0;
    }

    const matches = matcher.test(source);
    if (matcher.global || matcher.sticky) {
      matcher.lastIndex = 0;
    }

    return matches;
  });
}
