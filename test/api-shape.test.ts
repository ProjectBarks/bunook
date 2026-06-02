import { describe, expect, it } from "vitest";

describe("public api shape", () => {
  it("keeps the root api focused", async () => {
    const root = await import("../src/index.js");

    expect(root.createBunook).toEqual(expect.any(Function));
    expect(root.installCapture).toEqual(expect.any(Function));
    expect(root.Filters).toEqual(expect.any(Object));
    expect(root.Filters.reactComponentSource).toEqual(expect.any(Function));
    expect(root.Filters.storeName).toEqual(expect.any(Function));
    expect(root.Filters.storeClassName).toEqual(expect.any(Function));
    expect(root.find).toEqual(expect.any(Function));
    expect(root.findAll).toEqual(expect.any(Function));
    expect(root.findBulk).toEqual(expect.any(Function));
    expect(root.findOrThrow).toEqual(expect.any(Function));
    expect(root.findWithMeta).toEqual(expect.any(Function));
    expect(root.waitFor).toEqual(expect.any(Function));
    expect(root.waitForWithMeta).toEqual(expect.any(Function));
    expect(root.loadChunks).toEqual(expect.any(Function));
    expect(root.loadChunkEntry).toEqual(expect.any(Function));
    expect(root.lazyProxy).toEqual(expect.any(Function));
    expect(root.lazyFunction).toEqual(expect.any(Function));
    expect(root.mapCssClasses).toEqual(expect.any(Function));

    expect("packageName" in root).toBe(false);
    expect("createSyntheticRuntime" in root).toBe(false);
    expect("evaluateRuntimeCandidate" in root).toBe(false);
    expect("observeRuntimeFactories" in root).toBe(false);
    expect("createRuntimeRegistry" in root).toBe(false);
    expect("searchFactories" in root).toBe(false);
    expect("findFactory" in root).toBe(false);
    expect("findFactoryId" in root).toBe(false);
    expect("loadSourceDerivedChunkEntry" in root).toBe(false);
    expect("lazyComponent" in root).toBe(false);
    expect("filters" in root).toBe(false);
  });

  it("exports advanced helpers from bunook core", async () => {
    const core = await import("../src/core.js");

    expect(core.createRuntimeRegistry).toEqual(expect.any(Function));
    expect(core.evaluateRuntimeCandidate).toEqual(expect.any(Function));
    expect(core.observeRuntimeFactories).toEqual(expect.any(Function));
    expect(core.searchFactories).toEqual(expect.any(Function));
    expect(core.findFactory).toEqual(expect.any(Function));
    expect(core.findFactoryId).toEqual(expect.any(Function));
    expect(core.loadSourceDerivedChunkEntry).toEqual(expect.any(Function));

    expect("Filters" in core).toBe(false);
    expect("coreFilters" in core).toBe(false);
  });

  it("exports synthetic runtime helpers from bunook testing", async () => {
    const testing = await import("../src/testing.js");

    expect(testing.createSyntheticRuntime).toEqual(expect.any(Function));
  });
});
