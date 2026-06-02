import { describe, expect, it } from "vitest";

import { packageName } from "../src/index.js";

describe("package", () => {
  it("exposes the Bunook package marker", () => {
    expect(packageName).toBe("bunook");
  });
});
