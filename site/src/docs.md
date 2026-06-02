## warning

this is not a stable platform api.

bundlers can change runtime internals at any time. bunook gives you sharp tools for observing generated bundles, but you should still guard every hook with feature checks and dispose anything you attach.

by proceeding, you acknowledge that runtime hooks can break when the target app changes its bundler, runtime shape, chunk ids, minifier output, or lazy loading strategy.

## install

```bash
npm install bunook
```

## how it works & motivation

by default, you cannot access generated bundle internals.

bundlers create a runtime function that knows about module factories, module cache entries, async chunks, public paths, and small helper methods. application code usually never exposes that runtime. if you need to inspect a generated module graph from the outside, you have to capture the runtime first.

bunook gives you a typed layer over that runtime:

- `installCapture` observes runtime registration and stores accepted runtimes in a registry
- `filters` describe the export shape or source pattern you want
- `find`, `findAll`, and `findBulk` search loaded module exports
- `waitFor` subscribes to future modules when a lazy chunk has not loaded yet
- `loadChunks`, `loadChunkEntry`, and `loadSourceDerivedChunkEntry` ask the runtime to load code
- `lazyProxy` and `lazyComponent` defer lookups until the first real access

the important idea is that you search by behavior and shape, not by generated module id.

```typescript
import { filters, find, installCapture } from "bunook";

const capture = installCapture();
const runtime = capture.registry.getActive();

if (runtime) {
  const store = find(runtime, filters.byProps("getState", "subscribe"));
  console.log(store);
}
```

here, `filters.byProps("getState", "subscribe")` is more stable than a module id because the module id can change after every build.

## how to use

we recommend installing bunook before the target runtime registers modules.

in a browser page, run capture setup before the app bundle executes. in a userscript or injected script, that usually means injecting at document start. in a controlled test, you can use `createSyntheticRuntime` instead of a real browser bundle.

### capture a runtime

`installCapture` creates a controller. the controller owns a runtime registry and a cleanup function.

```typescript
import { installCapture } from "bunook";

const diagnostics: unknown[] = [];

const capture = installCapture({
  diagnostics,
  metadata: {
    target: "main-app",
  },
});

const runtime = capture.registry.getActive();

if (!runtime) {
  console.warn("runtime has not registered yet", diagnostics);
}
```

dispose capture when your tool unloads.

```typescript
capture.dispose();
```

### capture from a chunk array

some runtimes expose a global chunk array. use `captureFromChunkArray` when you have access to that array and want to trigger a runtime callback.

```typescript
import { installCapture } from "bunook";

const capture = installCapture({
  methods: ["chunk-array"],
  chunkGlobal: window.webpackChunkApp,
});

capture.captureFromChunkArray();

const runtime = capture.registry.getActive();
```

if you already have a runtime factory in a test or adapter, pass it directly.

```typescript
capture.captureFromChunkArray(() => webpackRequire);
```

### accept or reject runtimes

large pages can contain multiple runtimes. use `acceptRuntime` and `rejectRuntime` to keep the one you actually want.

```typescript
import { installCapture } from "bunook";

const capture = installCapture({
  acceptRuntime({ candidate, factoryMap }) {
    return typeof candidate === "function" && Reflect.ownKeys(factoryMap).length > 20;
  },
  rejectRuntime({ candidate }) {
    return typeof candidate === "function" && candidate.name.includes("worker");
  },
});
```

### search loaded exports

`find` returns the first matching export. by default, bunook checks both the top-level module export and nested named exports.

```typescript
import { filters, find } from "bunook";

const dispatcher = find(runtime, filters.byProps("dispatch", "subscribe"));
```

use metadata when you need to know where the value came from.

```typescript
import { filters, find } from "bunook";

const match = find(runtime, filters.byProps("open", "close"), {
  includeMetadata: true,
});

if (match && "moduleId" in match) {
  console.log("matched module", match.moduleId, match.value);
}
```

use `findAll` when many modules can match.

```typescript
import { filters, findAll } from "bunook";

const cssModules = findAll(runtime, filters.byCssClasses("container", "button"));
```

use `findBulk` when you need several unrelated values and want a single scan.

```typescript
import { filters, findBulk } from "bunook";

const [router, store, modal] = findBulk(runtime, [
  filters.byProps("push", "replace"),
  filters.byProps("getState", "subscribe"),
  filters.bySource("openModal"),
]);
```

### map css modules

`mapCssClasses` turns stable class fragments into generated class names.

```typescript
import { find, filters, mapCssClasses } from "bunook";

const module = find(runtime, filters.byCssClasses("container", "button"));

if (module && typeof module === "object") {
  const classes = mapCssClasses(module as Record<string, unknown>, ["container", "button"]);
  console.log(classes.container, classes.button);
}
```

### wait for lazy exports

`waitFor` first checks loaded modules. if nothing matches, it subscribes to future module execution.

```typescript
import { filters, waitFor } from "bunook";

const match = await waitFor(runtime, filters.byProps("render", "displayName"), {
  timeoutMs: 5000,
});

console.log(match.moduleId, match.value);
```

you can also pass a prop name or list of prop names directly.

```typescript
const match = await waitFor(runtime, ["getState", "subscribe"]);
```

use an abort signal when the wait belongs to a UI lifecycle.

```typescript
const controller = new AbortController();

const pending = waitFor(runtime, filters.bySource("SettingsPanel"), {
  signal: controller.signal,
});

controller.abort();
await pending.catch(() => null);
```

### load chunks

`loadChunks` calls the runtime chunk ensure function for each chunk id.

```typescript
import { loadChunks } from "bunook";

await loadChunks(runtime, ["settings", "profile"], {
  timeoutMs: 8000,
});
```

use `loadChunkEntry` when you know the chunk ids and entry module id.

```typescript
import { loadChunkEntry } from "bunook";

const result = await loadChunkEntry(runtime, ["settings"], 7421);

console.log(result.entryModuleId, result.exports);
```

use `loadSourceDerivedChunkEntry` when a loaded factory contains enough source text to discover the chunk and entry ids.

```typescript
import { loadSourceDerivedChunkEntry } from "bunook";

const result = await loadSourceDerivedChunkEntry(runtime, {
  sourceMatcher: "SettingsPanel",
  chunkPattern: /chunks:\s*\[([^\]]+)\]/,
  entryPattern: /entry:\s*["']([^"']+)["']/,
  parseChunkIds(match) {
    return match[1].split(",").map((value) => value.trim().replaceAll("\"", ""));
  },
});

console.log(result.sourceModuleId, result.exports);
```

### lazy values

`lazyProxy` is useful when the value may not be loaded until a caller actually touches it.

```typescript
import { filters, find, lazyProxy } from "bunook";

const router = lazyProxy(() => {
  const value = find(runtime, filters.byProps("push", "replace"));
  if (!value) throw new Error("router not loaded");
  return value as { push(path: string): void; replace(path: string): void };
});

router.push("/settings");
```

`lazyComponent` is the same idea for callable component-like values.

```typescript
import { filters, find, lazyComponent } from "bunook";

const SettingsPanel = lazyComponent<{ id: string }, unknown>(() => {
  const value = find(runtime, filters.byWrappedComponentSource("SettingsPanel"));
  if (typeof value !== "function") throw new Error("settings panel not loaded");
  return value;
});
```

### build a test runtime

`createSyntheticRuntime` gives you a deterministic module graph for tests, examples, and adapter development.

```typescript
import { createRuntimeRegistry, createSyntheticRuntime, filters, find } from "bunook";

const synthetic = createSyntheticRuntime({
  modules: {
    store(module) {
      module.exports = {
        getState() {
          return { ready: true };
        },
        subscribe() {
          return () => {};
        },
      };
    },
  },
});

synthetic.require("store");

const registry = createRuntimeRegistry();
const runtime = registry.registerRuntime(synthetic.require);
const store = find(runtime, filters.byProps("getState", "subscribe"));

console.log(store);
```

## api reference

### installCapture

installs a capture controller and returns `{ registry, captureFromChunkArray, dispose }`.

```typescript
import { installCapture } from "bunook";

const capture = installCapture({
  methods: ["runtime-property", "chunk-array"],
  property: "m",
  mode: "default",
});
```

use this when you need to discover runtimes from the outside.

### createRuntimeRegistry

creates a registry for runtime handles. this is useful when you already have a runtime and do not need global capture.

```typescript
import { createRuntimeRegistry } from "bunook";

const registry = createRuntimeRegistry();
const runtime = registry.registerRuntime(webpackRequire, {
  metadata: { name: "main" },
});

console.log(registry.getActive() === runtime);
```

### observeRuntimeFactories

wraps factory execution so you can observe module candidates as they appear.

```typescript
import { observeRuntimeFactories } from "bunook";

const observation = observeRuntimeFactories(runtime, {
  onModule(event) {
    console.log(event.moduleId, event.candidates);
  },
});

observation.dispose();
```

### filters

returns predicates that work with `find`, `findAll`, `findBulk`, and `waitFor`.

```typescript
import { filters } from "bunook";

filters.byProps("dispatch", "subscribe");
filters.bySource("createElement", /displayName:\s*"Panel"/);
filters.byWrappedComponentSource("SettingsPanel");
filters.byCssClasses("container", "selected");
filters.byStoreName("UserStore");
```

### find / findAll / findBulk

search loaded exports.

```typescript
import { filters, find, findAll, findBulk } from "bunook";

const first = find(runtime, filters.byProps("getState"));
const all = findAll(runtime, filters.bySource("useSyncExternalStore"));
const many = findBulk(runtime, [
  filters.byProps("push"),
  filters.byProps("dispatch"),
]);
```

### searchFactories / findFactoryId / findFactory

search module factory source before the module has executed.

```typescript
import { findFactory, findFactoryId, searchFactories } from "bunook";

const matches = searchFactories(runtime, ["SettingsPanel"]);
const moduleId = findFactoryId(runtime, /openSettings/);
const factory = findFactory(runtime, "profile-route");

console.log(matches, moduleId, factory);
```

### waitFor

waits for a loaded or future export.

```typescript
import { filters, waitFor } from "bunook";

const match = await waitFor(runtime, filters.byProps("openModal"), {
  callback(match) {
    console.log("matched", match.moduleId);
  },
  timeoutMs: 5000,
});
```

### loadChunks / loadChunkEntry / loadSourceDerivedChunkEntry

loads runtime chunks and optionally executes the entry module.

```typescript
import { loadChunkEntry, loadChunks, loadSourceDerivedChunkEntry } from "bunook";

await loadChunks(runtime, ["settings"]);

const direct = await loadChunkEntry(runtime, ["settings"], "settings-entry");

const derived = await loadSourceDerivedChunkEntry(runtime, {
  sourceMatcher: "SettingsPanel",
  chunkPattern: /chunk:\s*["']([^"']+)["']/,
  entryPattern: /entry:\s*["']([^"']+)["']/,
});
```

### lazyProxy / lazyComponent

defers lookup until first access.

```typescript
import { lazyComponent, lazyProxy } from "bunook";

const api = lazyProxy(() => {
  const value = find(runtime, filters.byProps("request"));
  if (!value) throw new Error("api not loaded");
  return value as { request(path: string): Promise<unknown> };
});

const Panel = lazyComponent(() => {
  const value = find(runtime, filters.byWrappedComponentSource("Panel"));
  if (typeof value !== "function") throw new Error("panel not loaded");
  return value;
});
```

### createSyntheticRuntime

creates a small webpack-like runtime for examples and tests.

```typescript
import { createSyntheticRuntime } from "bunook";

const runtime = createSyntheticRuntime({
  modules: {
    answer(module) {
      module.exports = 42;
    },
  },
});

console.log(runtime.require("answer"));
```
