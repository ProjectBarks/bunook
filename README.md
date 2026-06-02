> [!WARNING]
> this project works with bundler internals, which can change at any time.
>
> bunook can break when the target app changes its bundler, runtime shape, chunk ids, minifier output, or lazy loading strategy. use feature checks, timeouts, abort signals, and cleanup handles.

# bunook

bunook is a toolkit to **hack runtime bundles**

by default, you cannot access generated bundle internals. bunook hooks the runtime, tracks module factories, and lets you search exports without relying on source code.

- works outside app code - no source modification needed
- observes webpack-like runtimes and generated module factories
- no stable module ids required

```typescript
import { filters, find, installCapture } from "bunook";

const capture = installCapture();
const runtime = capture.registry.getActive();

if (runtime) {
  const store = find(runtime, filters.byProps("getState", "subscribe"));
  console.log(store);
}
```

docs: https://brandonbarker.me/bunook/

## warning

this is not a stable platform api.

bundlers can change runtime internals at any time. bunook gives you sharp tools for observing generated bundles, but you should still guard every hook with feature checks and dispose anything you attach.

## install

```bash
npm install bunook
```

## how it works & motivation

bundlers create a runtime function that knows about module factories, module cache entries, async chunks, public paths, and small helper methods. application code usually never exposes that runtime. if you need to inspect a generated module graph from the outside, you have to capture the runtime first.

bunook gives you a typed layer over that runtime:

- `installCapture` observes runtime registration and stores accepted runtimes in a registry
- `filters` describe the export shape or source pattern you want
- `find`, `findAll`, and `findBulk` search loaded module exports
- `waitFor` subscribes to future modules when a lazy chunk has not loaded yet
- `loadChunks`, `loadChunkEntry`, and `loadSourceDerivedChunkEntry` ask the runtime to load code
- `lazyProxy` and `lazyComponent` defer lookups until the first real access

the important idea is that you search by behavior and shape, not by generated module id.

## how to use

### capture a runtime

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

capture.dispose();
```

### capture from a chunk array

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

### search loaded exports

```typescript
import { filters, find, findAll, findBulk } from "bunook";

const dispatcher = find(runtime, filters.byProps("dispatch", "subscribe"));
const cssModules = findAll(runtime, filters.byCssClasses("container", "button"));

const [router, store, modal] = findBulk(runtime, [
  filters.byProps("push", "replace"),
  filters.byProps("getState", "subscribe"),
  filters.bySource("openModal"),
]);
```

### wait for lazy exports

```typescript
import { filters, waitFor } from "bunook";

const match = await waitFor(runtime, filters.byProps("render", "displayName"), {
  timeoutMs: 5000,
});

console.log(match.moduleId, match.value);
```

### load chunks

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

### lazy values

```typescript
import { filters, find, lazyComponent, lazyProxy } from "bunook";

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

### build a test runtime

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

### createRuntimeRegistry

creates a registry for runtime handles. use it when you already have a runtime and do not need global capture.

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

### loadChunks / loadChunkEntry / loadSourceDerivedChunkEntry

loads runtime chunks and optionally executes the entry module.

### lazyProxy / lazyComponent

defers lookup until first access.

### createSyntheticRuntime

creates a small webpack-like runtime for examples and tests.
