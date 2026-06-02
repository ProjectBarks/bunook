import { describe, expect, it } from "vitest";

import packageJson from "../package.json" with { type: "json" };
import {
  createRuntimeRegistry,
  createSyntheticRuntime,
  filters,
  find,
  findAll,
  findBulk,
  findFactory,
  findFactoryId,
  installCapture,
  lazyComponent,
  lazyProxy,
  loadChunkEntry,
  loadChunks,
  loadSourceDerivedChunkEntry,
  mapCssClasses,
  observeRuntimeFactories,
  packageName,
  searchFactories,
  waitFor
} from "../src/index.js";

describe("package", () => {
  it("exposes the Bunook package marker", () => {
    expect(packageName).toBe("bunook");
  });

  it("exports the documented public API from the package root", () => {
    expect(typeof installCapture).toBe("function");
    expect(typeof createRuntimeRegistry).toBe("function");
    expect(typeof createSyntheticRuntime).toBe("function");
    expect(typeof observeRuntimeFactories).toBe("function");
    expect(typeof searchFactories).toBe("function");
    expect(typeof findFactoryId).toBe("function");
    expect(typeof findFactory).toBe("function");
    expect(typeof filters.byProps).toBe("function");
    expect(typeof mapCssClasses).toBe("function");
    expect(typeof find).toBe("function");
    expect(typeof findAll).toBe("function");
    expect(typeof findBulk).toBe("function");
    expect(typeof waitFor).toBe("function");
    expect(typeof loadChunks).toBe("function");
    expect(typeof loadChunkEntry).toBe("function");
    expect(typeof loadSourceDerivedChunkEntry).toBe("function");
    expect(typeof lazyProxy).toBe("function");
    expect(typeof lazyComponent).toBe("function");
  });

  it("is configured as a public npm library", () => {
    expect(packageJson.name).toBe("bunook");
    expect(packageJson.private).toBe(false);
    expect(packageJson.type).toBe("module");
    expect(packageJson.main).toBe("./dist/index.js");
    expect(packageJson.types).toBe("./dist/index.d.ts");
    expect(packageJson.exports).toEqual({
      ".": {
        types: "./dist/index.d.ts",
        import: "./dist/index.js"
      },
      "./package.json": "./package.json"
    });
    expect(packageJson.files).toEqual(["dist", "README.md"]);
    expect(packageJson.sideEffects).toBe(false);
  });

  it("publishes with project metadata for npm and the docs site", () => {
    expect(packageJson.repository).toEqual({
      type: "git",
      url: "git+https://github.com/ProjectBarks/bunook.git"
    });
    expect(packageJson.homepage).toBe("https://brandonbarker.me/bunook/");
    expect(packageJson.bugs).toEqual({
      url: "https://github.com/ProjectBarks/bunook/issues"
    });
    expect(packageJson.keywords).toEqual(
      expect.arrayContaining([
        "webpack",
        "runtime",
        "bundle",
        "module",
        "hooks",
        "typescript"
      ])
    );
  });

  it("has scripts for library builds, publication checks, and docs deployment", () => {
    expect(packageJson.scripts.build).toBe("tsc -p tsconfig.build.json");
    expect(packageJson.scripts.prepublishOnly).toBe("pnpm check && pnpm test && pnpm build");
    expect(packageJson.scripts["site:dev"]).toBe("vite --config site/vite.config.ts");
    expect(packageJson.scripts["site:build"]).toBe("vite build --config site/vite.config.ts");
    expect(packageJson.scripts["site:preview"]).toBe("vite preview --config site/vite.config.ts");
  });
});
