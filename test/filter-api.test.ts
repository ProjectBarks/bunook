import { describe, expect, it } from "vitest";

import { Filters } from "../src/index.js";

describe("Filters api", () => {
  it("exposes short names for generic predicates", () => {
    function sourceCandidate() {
      return "needle haystack";
    }

    expect(Filters.props("send", "edit")({ send: true, edit: true })).toBe(true);
    expect(Filters.source("needle", /haystack/)(sourceCandidate)).toBe(true);
    expect(Filters.css("button", "label")({ root: "x_button_123", text: "label__abc" })).toBe(true);
  });

  it("composes predicates", () => {
    const hasOpen = Filters.props("open");
    const hasClose = Filters.props("close");

    expect(Filters.and(hasOpen, hasClose)({ open: true, close: true })).toBe(true);
    expect(Filters.and(hasOpen, hasClose)({ open: true })).toBe(false);
    expect(Filters.or(hasOpen, hasClose)({ close: true })).toBe(true);
    expect(Filters.not(hasOpen)({ close: true })).toBe(true);
  });

  it("keeps react-shaped and store-shaped helpers in the root namespace", () => {
    function Inner() {
      return "component-marker";
    }

    class Store {}
    Object.defineProperty(Store, "displayName", { value: "MessageStore" });

    expect(Filters.reactComponentSource("component-marker")({ type: Inner })).toBe(true);
    expect(Filters.storeName("MessageStore")(new Store())).toBe(true);
    expect(Filters.storeClassName("Store")(new Store())).toBe(true);
  });
});
