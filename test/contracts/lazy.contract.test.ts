import { describe, expect, test, vi } from "vitest";

import {
  lazyComponent,
  lazyProxy,
  type LazyDiagnostic
} from "../../src/lazy.js";

describe("lazy proxy contract", () => {
  test("does not evaluate before first access", () => {
    const lookup = vi.fn(() => ({ ready: true }));

    lazyProxy(lookup);

    expect(lookup).not.toHaveBeenCalled();
  });

  test("evaluates on first property read", () => {
    const lookup = vi.fn(() => ({ ready: true }));
    const lazy = lazyProxy<{ ready: boolean }>(lookup);

    expect(lazy.ready).toBe(true);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  test("caches successful result", () => {
    const lookup = vi.fn(() => ({ first: true, second: true }));
    const lazy = lazyProxy<{ first: boolean; second: boolean }>(lookup);

    expect(lazy.first).toBe(true);
    expect(lazy.second).toBe(true);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  test("retries failed lookup according to configured count", () => {
    let attempts = 0;
    const lookup = vi.fn(() => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("not loaded");
      }

      return { ready: true };
    });
    const lazy = lazyProxy<{ ready: boolean }>(lookup, { retries: 1 });

    expect(lazy.ready).toBe(true);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  test("reports final failure clearly", () => {
    const lookup = vi.fn(() => {
      throw new Error("not loaded");
    });
    const lazy = lazyProxy<{ ready: boolean }>(lookup, { retries: 1 });

    expect(() => lazy.ready).toThrow("Lazy lookup failed after 2 attempts: not loaded");
  });

  test("rejects primitive resolution for object-only operations", () => {
    const lazy = lazyProxy<{ ready: boolean }>(() => 7 as unknown as { ready: boolean });

    expect(() => lazy.ready).toThrow("Lazy lookup resolved to a primitive value");
  });

  test("records diagnostics", () => {
    const diagnostics: LazyDiagnostic[] = [];
    const lazy = lazyProxy<{ ready: boolean }>(() => {
      throw new Error("not loaded");
    }, { diagnostics });

    expect(() => lazy.ready).toThrow("not loaded");
    expect(diagnostics).toContainEqual({
      event: "lazy lookup failed",
      reason: "not loaded",
      severity: "warn",
      attempts: 1
    });
  });
});

describe("lazy component adapter contract", () => {
  test("defers lookup until first render", () => {
    const resolved = vi.fn(() => "rendered");
    const lookup = vi.fn(() => resolved);
    const Component = lazyComponent(lookup);

    expect(lookup).not.toHaveBeenCalled();
    expect(Component({ id: 1 })).toBe("rendered");
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(resolved).toHaveBeenCalledWith({ id: 1 });
  });

  test("caches successful component resolution", () => {
    const resolved = vi.fn(() => "rendered");
    const lookup = vi.fn(() => resolved);
    const Component = lazyComponent(lookup);

    Component({ id: 1 });
    Component({ id: 2 });

    expect(lookup).toHaveBeenCalledTimes(1);
    expect(resolved).toHaveBeenCalledTimes(2);
  });

  test("supports retry count", () => {
    let attempts = 0;
    const resolved = vi.fn(() => "rendered");
    const lookup = vi.fn(() => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("not loaded");
      }

      return resolved;
    });
    const Component = lazyComponent(lookup, { retries: 1 });

    expect(Component({ id: 1 })).toBe("rendered");
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  test("reports lookup failures through diagnostics", () => {
    const diagnostics: LazyDiagnostic[] = [];
    const Component = lazyComponent(() => {
      throw new Error("not loaded");
    }, { diagnostics });

    expect(() => Component({ id: 1 })).toThrow("Lazy lookup failed after 1 attempts: not loaded");
    expect(diagnostics).toContainEqual({
      event: "lazy lookup failed",
      reason: "not loaded",
      severity: "warn",
      attempts: 1
    });
  });
});
