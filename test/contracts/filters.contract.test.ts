import { describe, expect, test } from "vitest";

import { filters, mapCssClasses } from "../../src/filters.js";

describe("property filter contract", () => {
  test("matches one property", () => {
    expect(filters.byProps("send")({ send: () => undefined })).toBe(true);
  });

  test("matches multiple properties", () => {
    expect(filters.byProps("send", "edit")({ send: true, edit: true })).toBe(true);
  });

  test("rejects missing property", () => {
    expect(filters.byProps("send", "edit")({ send: true })).toBe(false);
  });

  test("rejects undefined property value", () => {
    expect(filters.byProps("send")({ send: undefined })).toBe(false);
  });

  test("does not crash on primitive candidates", () => {
    expect(filters.byProps("send")(7)).toBe(false);
    expect(filters.byProps("send")("send")).toBe(false);
  });

  test("does not crash on nullish candidates", () => {
    expect(filters.byProps("send")(null)).toBe(false);
    expect(filters.byProps("send")(undefined)).toBe(false);
  });

  test("does not treat arbitrary-property proxies as valid matches", () => {
    const proxy = new Proxy(
      {},
      {
        get: () => "always-present"
      }
    );

    expect(filters.byProps("send")(proxy)).toBe(false);
  });
});

describe("source filter contract", () => {
  test("accepts functions only", () => {
    expect(filters.bySource("needle")({ source: "needle" })).toBe(false);
  });

  test("matches all source matchers", () => {
    function candidate() {
      return "needle haystack";
    }

    expect(filters.bySource("needle", /haystack/)(candidate)).toBe(true);
  });

  test("rejects when any source matcher misses", () => {
    function candidate() {
      return "needle";
    }

    expect(filters.bySource("needle", "missing")(candidate)).toBe(false);
  });

  test("resets mutable regular expression state", () => {
    function candidate() {
      return "needle needle";
    }

    const matcher = /needle/g;
    const filter = filters.bySource(matcher);

    expect(filter(candidate)).toBe(true);
    expect(filter(candidate)).toBe(true);
    expect(matcher.lastIndex).toBe(0);
  });

  test("reports source access failures", () => {
    const diagnostics: Array<Record<string, unknown>> = [];
    const candidate = new Proxy(function candidate() {}, {
      get(target, property, receiver) {
        if (property === "toString") {
          throw new Error("source unavailable");
        }

        return Reflect.get(target, property, receiver);
      }
    });

    expect(filters.bySource("needle", { diagnostics })(candidate)).toBe(false);
    expect(diagnostics).toEqual([
      {
        event: "filter source access failed",
        severity: "warn",
        reason: "source unavailable"
      }
    ]);
  });
});

describe("component filter contract", () => {
  test("matches direct component function source", () => {
    function Component() {
      return "component-marker";
    }

    expect(filters.byWrappedComponentSource("component-marker")(Component)).toBe(true);
  });

  test("unwraps configured memo-like wrapper", () => {
    function Inner() {
      return "memo-marker";
    }

    expect(filters.byWrappedComponentSource("memo-marker")({ type: Inner })).toBe(true);
  });

  test("unwraps configured forward-ref-like wrapper", () => {
    function Inner() {
      return "forward-marker";
    }

    expect(filters.byWrappedComponentSource("forward-marker")({ render: Inner })).toBe(true);
  });

  test("stops on unknown wrapper shape", () => {
    function Inner() {
      return "hidden-marker";
    }

    expect(filters.byWrappedComponentSource("hidden-marker")({ inner: Inner })).toBe(false);
  });

  test("uses caller-provided wrapper detection", () => {
    function Inner() {
      return "custom-marker";
    }

    const filter = filters.byWrappedComponentSource("custom-marker", {
      unwrap: value => value?.inner
    });

    expect(filter({ inner: Inner })).toBe(true);
  });
});

describe("CSS class map filter contract", () => {
  test("matches all requested class fragments", () => {
    expect(
      filters.byCssClasses("button", "label")({
        root: "x_button_123",
        text: "label__abc"
      })
    ).toBe(true);
  });

  test("rejects when one requested class fragment is absent", () => {
    expect(
      filters.byCssClasses("button", "missing")({
        root: "x_button_123",
        text: "label__abc"
      })
    ).toBe(false);
  });

  test("tolerates underscores around fragments", () => {
    expect(filters.byCssClasses("button")({ root: "x_button_123" })).toBe(true);
  });

  test("tolerates word boundaries around fragments", () => {
    expect(filters.byCssClasses("button")({ root: "button primary" })).toBe(true);
  });

  test("maps requested names to matching mangled values", () => {
    expect(
      mapCssClasses(
        {
          root: "x_button_123",
          text: "label__abc"
        },
        ["button", "label"]
      )
    ).toEqual({
      button: "x_button_123",
      label: "label__abc"
    });
  });
});

describe("store-name filter contract", () => {
  test("matches configured constructor metadata source", () => {
    class Store {}
    Object.defineProperty(Store, "displayName", { value: "MessageStore" });

    expect(filters.byStoreName("MessageStore")(new Store())).toBe(true);
  });

  test("rejects candidates without configured store metadata", () => {
    expect(filters.byStoreName("MessageStore")({})).toBe(false);
  });
});
