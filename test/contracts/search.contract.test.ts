import { describe, expect, test } from "vitest";

import { createRuntimeRegistry } from "../../src/runtime-registry.js";
import { find, findAll, findBulk } from "../../src/search.js";
import type { SearchDiagnostic } from "../../src/search.js";
import { createSyntheticRuntime } from "../../src/test-runtime.js";

describe("loaded cache search contract", () => {
  test("find scans loaded modules only", () => {
    const { handle } = createSearchFixture();

    expect(find(handle, candidate => candidate?.kind === "loaded")).toEqual({
      kind: "loaded"
    });
    expect(find(handle, candidate => candidate?.kind === "unloaded")).toBeNull();
  });

  test("find skips unloaded cache records", () => {
    const { handle, runtime } = createSearchFixture();

    expect(runtime.require.c.unloaded).toBeUndefined();
    expect(find(handle, candidate => candidate?.kind === "unloaded")).toBeNull();
  });

  test("find skips nullish exports", () => {
    const { handle } = createSearchFixture();

    expect(find(handle, candidate => candidate == null)).toBeNull();
  });

  test("find tests top-level export before nested exports", () => {
    const { handle } = createSearchFixture();

    const result = find(handle, candidate => candidate?.marker === "same");

    expect(result).toEqual({
      marker: "same",
      level: "top",
      nested: { marker: "same", level: "nested" }
    });
  });

  test("find respects top-level-only mode", () => {
    const { handle } = createSearchFixture();

    expect(
      find(handle, candidate => candidate?.nestedOnly === true, {
        topLevelOnly: true
      })
    ).toBeNull();
  });

  test("find returns match and module ID in metadata mode", () => {
    const { handle } = createSearchFixture();

    expect(
      find(handle, candidate => candidate?.kind === "loaded", {
        includeMetadata: true
      })
    ).toEqual({
      moduleId: "loaded",
      value: { kind: "loaded" }
    });
  });

  test("find returns null in non-strict miss mode", () => {
    const { handle } = createSearchFixture();

    expect(find(handle, candidate => candidate?.missing === true)).toBeNull();
  });

  test("find reports diagnostic in non-strict miss mode", () => {
    const { handle, diagnostics } = createSearchFixture();

    find(handle, candidate => candidate?.missing === true, {
      diagnostics
    });

    expect(diagnostics).toEqual([
      {
        event: "search miss",
        method: "find",
        runtimeId: handle.id,
        severity: "warn"
      }
    ]);
  });

  test("find throws or returns structured failure in strict miss mode", () => {
    const { handle } = createSearchFixture();

    expect(() =>
      find(handle, candidate => candidate?.missing === true, {
        strict: true
      })
    ).toThrow("Bunook search miss: find");
  });

  test("findAll returns every matching candidate", () => {
    const { handle } = createSearchFixture();

    expect(findAll(handle, candidate => candidate?.tag === "multi")).toEqual([
      { tag: "multi", name: "top", nested: { tag: "multi", name: "nested" } },
      { tag: "multi", name: "nested" },
      { tag: "multi", name: "second" }
    ]);
  });

  test("findAll respects top-level-only mode", () => {
    const { handle } = createSearchFixture();

    expect(
      findAll(handle, candidate => candidate?.tag === "multi", {
        topLevelOnly: true
      })
    ).toEqual([
      { tag: "multi", name: "top", nested: { tag: "multi", name: "nested" } },
      { tag: "multi", name: "second" }
    ]);
  });

  test("findBulk returns results in predicate order", () => {
    const { handle } = createSearchFixture();

    expect(
      findBulk(handle, [
        candidate => candidate?.kind === "loaded",
        candidate => candidate?.tag === "multi" && candidate?.name === "second"
      ])
    ).toEqual([{ kind: "loaded" }, { tag: "multi", name: "second" }]);
  });

  test("findBulk scans cache once", () => {
    const { handle } = createSearchFixture();
    const visited = new Set<PropertyKey>();

    findBulk(
      handle,
      [
        candidate => candidate?.kind === "loaded",
        candidate => candidate?.tag === "multi" && candidate?.name === "second"
      ],
      {
        onVisitModule: moduleId => visited.add(moduleId)
      }
    );

    expect([...visited]).toEqual(["loaded", "same", "nested", "multi", "multiSecond"]);
  });

  test("findBulk stops after all predicates match", () => {
    const { handle } = createSearchFixture();
    const visited = new Set<PropertyKey>();

    findBulk(
      handle,
      [
        candidate => candidate?.kind === "loaded",
        candidate => candidate?.marker === "same"
      ],
      {
        onVisitModule: moduleId => visited.add(moduleId)
      }
    );

    expect([...visited]).toEqual(["loaded", "same"]);
  });

  test("findBulk reports partial misses", () => {
    const { handle, diagnostics } = createSearchFixture();

    expect(
      findBulk(
        handle,
        [
          candidate => candidate?.kind === "loaded",
          candidate => candidate?.missing === true
        ],
        { diagnostics }
      )
    ).toEqual([{ kind: "loaded" }, null]);

    expect(diagnostics).toEqual([
      {
        event: "search miss",
        method: "findBulk",
        runtimeId: handle.id,
        severity: "warn",
        missingIndexes: [1]
      }
    ]);
  });
});

function createSearchFixture() {
  const registry = createRuntimeRegistry();
  const runtime = createSyntheticRuntime({
    modules: {
      loaded: { exports: { kind: "loaded" } },
      unloaded: { exports: { kind: "unloaded" } },
      nullish: { exports: null },
      same: {
        exports: {
          marker: "same",
          level: "top",
          nested: { marker: "same", level: "nested" }
        }
      },
      nested: {
        exports: {
          wrapper: { nestedOnly: true }
        }
      },
      multi: {
        exports: {
          tag: "multi",
          name: "top",
          nested: { tag: "multi", name: "nested" }
        }
      },
      multiSecond: {
        exports: {
          tag: "multi",
          name: "second"
        }
      }
    }
  });

  runtime.require("loaded");
  runtime.require("nullish");
  runtime.require("same");
  runtime.require("nested");
  runtime.require("multi");
  runtime.require("multiSecond");

  const handle = registry.registerRuntime(runtime.require);
  const diagnostics: SearchDiagnostic[] = [];

  return { diagnostics, handle, runtime };
}
