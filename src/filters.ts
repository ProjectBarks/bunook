import type { SearchDiagnostic } from "./search.js";

export type FilterFn = (candidate: any) => boolean;
export type SourceMatcher = string | RegExp;

export type SourceFilterOptions = {
  diagnostics?: Array<SearchDiagnostic | Record<string, unknown>>;
};

export type ComponentFilterOptions = SourceFilterOptions & {
  unwrap?: (candidate: any) => any;
};

export const filters = {
  byProps: (...props: string[]): FilterFn => {
    return candidate => {
      if (!isObjectLike(candidate) || hasArbitraryPropertyProxyShape(candidate)) {
        return false;
      }

      return props.every(prop => candidate[prop] !== undefined);
    };
  },
  bySource: (
    ...args: Array<SourceMatcher | SourceFilterOptions>
  ): FilterFn => {
    const { matchers, options } = splitSourceArgs(args);

    return candidate => matchSource(candidate, matchers, options);
  },
  byWrappedComponentSource: (
    ...args: Array<SourceMatcher | ComponentFilterOptions>
  ): FilterFn => {
    const { matchers, options } = splitComponentArgs(args);

    return candidate => {
      let current = candidate;

      for (let depth = 0; depth < 8; depth += 1) {
        if (matchSource(current, matchers, options)) {
          return true;
        }

        const customNext = options.unwrap?.(current);
        if (customNext != null && customNext !== current) {
          current = customNext;
          continue;
        }

        if (isObjectLike(current) && current.type != null) {
          current = current.type;
          continue;
        }

        if (isObjectLike(current) && current.render != null) {
          current = current.render;
          continue;
        }

        return false;
      }

      return false;
    };
  },
  byCssClasses: (...classes: string[]): FilterFn => {
    return candidate => {
      if (!isObjectLike(candidate)) {
        return false;
      }

      try {
        mapCssClasses(candidate, classes);
        return true;
      } catch {
        return false;
      }
    };
  },
  byStoreName: (name: string): FilterFn => {
    return candidate => candidate?.constructor?.displayName === name || candidate?.constructor?.name === name;
  }
};

export const Filters = {
  ...filters,
  props: filters.byProps,
  source: filters.bySource,
  reactComponentSource: filters.byWrappedComponentSource,
  css: filters.byCssClasses,
  storeName: filters.byStoreName,
  storeClassName: (name: string): FilterFn => {
    return candidate => candidate?.constructor?.name === name;
  },
  and: (...predicates: FilterFn[]): FilterFn => {
    return candidate => predicates.every(predicate => predicate(candidate));
  },
  or: (...predicates: FilterFn[]): FilterFn => {
    return candidate => predicates.some(predicate => predicate(candidate));
  },
  not: (predicate: FilterFn): FilterFn => {
    return candidate => !predicate(candidate);
  }
};

export function mapCssClasses(
  module: Record<string, unknown>,
  classes: readonly string[]
): Record<string, string> {
  const values = Object.values(module);
  const mapped: Record<string, string> = {};

  for (const className of classes) {
    const regex = makeClassNameRegex(className);
    const match = values.find(value => typeof value === "string" && regex.test(value));

    if (typeof match !== "string") {
      throw new Error(`CSS class fragment not found: ${className}`);
    }

    mapped[className] = match;
  }

  return mapped;
}

function splitSourceArgs(args: Array<SourceMatcher | SourceFilterOptions>) {
  const maybeOptions = args.at(-1);
  const options = isOptionsObject(maybeOptions) ? maybeOptions : {};
  const matchers = (isOptionsObject(maybeOptions) ? args.slice(0, -1) : args) as SourceMatcher[];

  return { matchers, options };
}

function splitComponentArgs(args: Array<SourceMatcher | ComponentFilterOptions>) {
  const maybeOptions = args.at(-1);
  const options = isOptionsObject(maybeOptions) ? maybeOptions as ComponentFilterOptions : {};
  const matchers = (isOptionsObject(maybeOptions) ? args.slice(0, -1) : args) as SourceMatcher[];

  return { matchers, options };
}

function matchSource(candidate: any, matchers: SourceMatcher[], options: SourceFilterOptions) {
  if (typeof candidate !== "function") {
    return false;
  }

  let source: string;
  try {
    source = candidate.toString();
  } catch (error) {
    options.diagnostics?.push({
      event: "filter source access failed",
      severity: "warn",
      reason: error instanceof Error ? error.message : String(error)
    });
    return false;
  }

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

function makeClassNameRegex(className: string) {
  return new RegExp(`(?:\\b|_)${escapeRegExp(className)}(?:\\b|_)`);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasArbitraryPropertyProxyShape(candidate: Record<PropertyKey, any>) {
  const probe = "__bunook_proxy_probe__";
  return !Object.prototype.hasOwnProperty.call(candidate, probe) && candidate[probe] !== undefined;
}

function isOptionsObject(value: unknown): value is SourceFilterOptions {
  return isObjectLike(value) && !(value instanceof RegExp);
}

function isObjectLike(value: unknown): value is Record<PropertyKey, any> {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}
