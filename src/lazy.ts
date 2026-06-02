export type LazyDiagnostic = {
  event: "lazy lookup failed";
  severity: "warn";
  reason: string;
  attempts: number;
};

export type LazyOptions = {
  diagnostics?: LazyDiagnostic[];
  retries?: number;
};

type LazyState<T> = {
  attempts: number;
  cached?: T;
  diagnostics?: LazyDiagnostic[];
  lookup: () => T;
  retries: number;
  resolved: boolean;
};

export function lazyProxy<T extends object>(
  lookup: () => T,
  options: LazyOptions = {}
): T {
  const state: LazyState<T> = {
    attempts: 0,
    ...(options.diagnostics != null ? { diagnostics: options.diagnostics } : {}),
    lookup,
    retries: options.retries ?? 0,
    resolved: false
  };

  return new Proxy(function lazyProxyTarget() {}, {
    get(_target, property) {
      const resolved = resolveLazy(state);
      if (!isObjectLike(resolved)) {
        throw new Error("Lazy lookup resolved to a primitive value");
      }

      return resolved[property as keyof T];
    },
    has(_target, property) {
      const resolved = resolveLazy(state);
      if (!isObjectLike(resolved)) {
        throw new Error("Lazy lookup resolved to a primitive value");
      }

      return property in resolved;
    },
    ownKeys() {
      const resolved = resolveLazy(state);
      if (!isObjectLike(resolved)) {
        throw new Error("Lazy lookup resolved to a primitive value");
      }

      return Reflect.ownKeys(resolved);
    },
    set(_target, property, value) {
      const resolved = resolveLazy(state);
      if (!isObjectLike(resolved)) {
        throw new Error("Lazy lookup resolved to a primitive value");
      }

      resolved[property as keyof T] = value;
      return true;
    }
  }) as unknown as T;
}

export function lazyComponent<Props, Result>(
  lookup: () => (props: Props) => Result,
  options: LazyOptions = {}
) {
  const state: LazyState<(props: Props) => Result> = {
    attempts: 0,
    ...(options.diagnostics != null ? { diagnostics: options.diagnostics } : {}),
    lookup,
    retries: options.retries ?? 0,
    resolved: false
  };

  return function BunookLazyComponent(props: Props) {
    const component = resolveLazy(state);
    if (typeof component !== "function") {
      throw new Error("Lazy lookup resolved to a non-callable component");
    }

    return component(props);
  };
}

export const lazyFunction = lazyComponent;

function resolveLazy<T>(state: LazyState<T>): T {
  if (state.resolved) {
    return state.cached as T;
  }

  const maxAttempts = state.retries + 1;
  let lastError: unknown;

  while (state.attempts < maxAttempts) {
    state.attempts += 1;
    try {
      const value = state.lookup();
      state.cached = value;
      state.resolved = true;
      return value;
    } catch (error) {
      lastError = error;
    }
  }

  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  state.diagnostics?.push({
    event: "lazy lookup failed",
    severity: "warn",
    reason,
    attempts: state.attempts
  });
  throw new Error(`Lazy lookup failed after ${state.attempts} attempts: ${reason}`);
}

function isObjectLike(value: unknown): value is Record<PropertyKey, any> {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}
