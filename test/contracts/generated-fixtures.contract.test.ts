import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, test } from "vitest";

import { installCapture } from "../../src/capture.js";
import { loadChunkEntry } from "../../src/chunk-loading.js";
import { observeRuntimeFactories } from "../../src/observation.js";
import { createRuntimeRegistry, type RuntimeHandle } from "../../src/runtime-registry.js";
import { find, findBulk } from "../../src/search.js";
import { filters, mapCssClasses } from "../../src/filters.js";
import { waitFor, waitForWithMeta } from "../../src/wait-for.js";
import { searchFactories } from "../../src/factory-search.js";
import { lazyProxy } from "../../src/lazy.js";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const fixtureDir = path.join(rootDir, "test/fixtures/webpack5");
const mainBundlePath = path.join(fixtureDir, "dist/main.cjs");
const dynamicChunkPath = path.join(
  fixtureDir,
  "dist/test_fixtures_webpack5_src_dynamic_js.chunk.cjs"
);
const webMainBundlePath = path.join(fixtureDir, "dist-web/main.js");
const webpack4MainBundlePath = path.join(rootDir, "test/fixtures/webpack4/dist/main.cjs");
const webpack4ChunkPath = path.join(rootDir, "test/fixtures/webpack4/dist/0.chunk.cjs");
const dynamicChunkId = "test_fixtures_webpack5_src_dynamic_js";
const dynamicModuleId = "./test/fixtures/webpack5/src/dynamic.js";
const webpack4DynamicModuleId = "./test/fixtures/webpack4/src/dynamic.js";

describe("generated bundle fixture contract", () => {
  beforeAll(() => {
    execFileSync("pnpm", ["run", "build:fixtures"], {
      cwd: rootDir,
      stdio: "pipe"
    });
  });

  test("captures a generated webpack 5 runtime", () => {
    const { controller, handle } = loadGeneratedFixture();

    expect(handle.require.e).toBeTypeOf("function");
    expect(handle.require.m).toBeTypeOf("object");
    controller.dispose();
  });

  test("finds loaded exports in a generated bundle", async () => {
    const { bundle, controller, handle } = loadGeneratedFixture();
    observeRuntimeFactories(handle);

    await bundle.loadDynamic();

    expect(find(handle, filters.byProps("delayedReady"))).toMatchObject({
      delayedReady: { ready: true }
    });
    controller.dispose();
  });

  test("observes delayed dynamic-import factories", async () => {
    const { bundle, controller, handle } = loadGeneratedFixture();
    const factories: PropertyKey[] = [];

    observeRuntimeFactories(handle, {
      onFactory(record) {
        factories.push(record.moduleId);
      }
    });
    await bundle.loadDynamic();

    expect(factories).toContain(dynamicModuleId);
    controller.dispose();
  });

  test("waits for a delayed module in a generated bundle", async () => {
    const { bundle, controller, handle } = loadGeneratedFixture();
    observeRuntimeFactories(handle);
    const promise = waitForWithMeta(handle, "delayedReady");

    await bundle.loadDynamic();

    await expect(promise).resolves.toMatchObject({
      moduleId: dynamicModuleId,
      value: {
        delayedReady: { ready: true }
      }
    });
    controller.dispose();
  });

  test("explicitly loads a dynamic chunk and executes its entry", async () => {
    const { controller, handle } = loadGeneratedFixture();
    observeRuntimeFactories(handle);

    await expect(loadChunkEntry(handle, [dynamicChunkId], dynamicModuleId)).resolves.toMatchObject({
      entryModuleId: dynamicModuleId,
      exports: {
        delayedReady: { ready: true }
      }
    });
    controller.dispose();
  });

  test("captures through chunk-array fallback when direct capture is late", () => {
    const source = readFileSync(webMainBundlePath, "utf8");
    const currentScript = {
      src: "http://localhost/assets/main.js",
      tagName: "script"
    };
    const sandbox = {
      clearTimeout,
      console,
      document: {
        createElement: () => ({}),
        currentScript,
        getElementsByTagName: () => [currentScript],
        head: {
          appendChild: () => undefined
        }
      },
      self: {},
      setTimeout
    };
    vm.runInNewContext(source, sandbox);
    const chunkGlobal = (sandbox.self as Record<string, unknown[]>).webpackChunkbunook_generated_web;
    if (chunkGlobal == null) {
      throw new Error("Generated web chunk global was not installed");
    }
    const registry = createRuntimeRegistry();
    const controller = installCapture({
      acceptEmptyFactoryMap: true,
      acceptRuntime: () => true,
      chunkGlobal,
      methods: ["chunk-array"],
      registry
    });

    controller.captureFromChunkArray();

    expect(registry.getActive()?.metadata.captureMethod).toBe("chunk-array");
    expect(registry.getActive()?.require.e).toBeTypeOf("function");
    controller.dispose();
  });

  test("works against webpack 4 output", () => {
    const { bundle, controller, handle } = loadGeneratedWebpack4Fixture();
    observeRuntimeFactories(handle);

    expect(find(handle, filters.byProps("webpack4NamedValue"))).toMatchObject({
      webpack4NamedValue: "loaded-from-generated-webpack-4"
    });

    return bundle.loadWebpack4Dynamic()
      .then(() => waitForWithMeta(handle, "webpack4DelayedReady"))
      .then(match => {
        expect(match).toMatchObject({
          moduleId: webpack4DynamicModuleId,
          value: {
            webpack4DelayedReady: {
              ready: true,
              version: 4
            }
          }
        });
        controller.dispose();
      });
  });

  test("proves generated webpack 4 search filters and factory source search", () => {
    const { controller, handle } = loadGeneratedWebpack4Fixture();

    const [propertyMatch, sourceMatch, cssMatch] = findBulk(handle, [
      filters.byProps("webpack4NamedValue"),
      filters.bySource("generated-webpack-4-source-marker"),
      filters.byCssClasses("button", "root")
    ]);
    const cssMap = mapCssClasses(cssMatch as Record<string, unknown>, ["button", "root"]);
    const factoryMatches = searchFactories(handle, ["webpack4SearchableFunction"]);

    expect(propertyMatch).toMatchObject({
      webpack4NamedValue: "loaded-from-generated-webpack-4"
    });
    expect(sourceMatch).toBeTypeOf("function");
    expect(cssMap).toEqual({
      button: "button_hash4",
      root: "root_hash4"
    });
    expect(factoryMatches[0]?.moduleId).toBe("./test/fixtures/webpack4/src/index.js");
    controller.dispose();
  });

  test("proves generated lazy lookup diagnostics disposal and unsafe export handling", async () => {
    const { bundle, controller, handle } = loadGeneratedWebpack4Fixture();
    const diagnostics: Array<Record<string, unknown>> = [];
    const observation = observeRuntimeFactories(handle, { diagnostics });
    const lazyDynamic = lazyProxy(() => find(handle, filters.byProps("webpack4DelayedReady")) as {
      webpack4DelayedReady: { ready: boolean; version: number };
    });

    await bundle.loadWebpack4Dynamic();
    observeRuntimeFactories(handle, { diagnostics });
    delete handle.require.c[webpack4DynamicModuleId];
    handle.require(webpack4DynamicModuleId);

    expect(lazyDynamic.webpack4DelayedReady).toEqual({ ready: true, version: 4 });
    expect(diagnostics).toContainEqual({
      event: "unsafe export ignored",
      exportKey: "webpack4UnsafeBytes",
      moduleId: webpack4DynamicModuleId,
      reason: "unsafe export value",
      runtimeId: handle.id,
      severity: "warn"
    });
    expect(observation.dispose()).toEqual({
      limitations: ["factory wrappers remain installed"]
    });
    controller.dispose();
    expect(handle.disposed).toBe(true);
  });
});

function loadGeneratedFixture(): {
  bundle: { loadDynamic: () => Promise<unknown> };
  controller: ReturnType<typeof installCapture>;
  handle: RuntimeHandle;
} {
  clearGeneratedFixtureCache();
  const registry = createRuntimeRegistry();
  const controller = installCapture({
    acceptEmptyFactoryMap: true,
    acceptRuntime: () => true,
    registry
  });
  const bundle = require(mainBundlePath) as { loadDynamic: () => Promise<unknown> };
  const handle = registry.getActive();

  if (handle == null) {
    controller.dispose();
    throw new Error("Generated webpack runtime was not captured");
  }

  return { bundle, controller, handle };
}

function clearGeneratedFixtureCache() {
  for (const candidate of [
    mainBundlePath,
    dynamicChunkPath,
    webpack4MainBundlePath,
    webpack4ChunkPath
  ]) {
    const resolved = require.resolve(candidate);
    delete require.cache[resolved];
  }
}

function loadGeneratedWebpack4Fixture(): {
  bundle: { loadWebpack4Dynamic: () => Promise<unknown> };
  controller: ReturnType<typeof installCapture>;
  handle: RuntimeHandle;
} {
  clearGeneratedFixtureCache();
  const registry = createRuntimeRegistry();
  const controller = installCapture({
    acceptRuntime: () => true,
    registry
  });
  const bundle = require(webpack4MainBundlePath) as {
    loadWebpack4Dynamic: () => Promise<unknown>;
  };
  const handle = registry.getActive();

  if (handle == null) {
    controller.dispose();
    throw new Error("Generated webpack 4 runtime was not captured");
  }

  return { bundle, controller, handle };
}
