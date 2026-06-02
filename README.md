> [!WARNING]
> bunook gives you a stable, tested interface for working with bundler internals.
>
> webpack and the target application can still change outside bunook's control. bunook reduces that risk by centralizing capture, search, waiting, chunk loading, diagnostics, cleanup, and tests behind one API.

# bunook

bunook is a toolkit to **hack runtime bundles**

by default, you cannot access generated bundle internals. bunook captures webpack-like runtimes, tracks module factories, waits for lazy modules, and gives you a typed interface for searching exports by shape instead of generated ids.

```typescript
import { createBunook, Filters } from "bunook";

const bunook = createBunook();

await bunook.waitForRuntime();

const store = bunook.findOrThrow(
  Filters.props("getState", "subscribe")
);

bunook.dispose();
```

docs: https://brandonbarker.me/bunook/

## stability

bunook's public api is intended to be the stable part.

the moving part is the generated bundle you are inspecting. webpack, another bundler, or the target app can change runtime shape, chunk ids, minifier output, module cache behavior, and lazy loading strategy outside bunook's control.

bunook exists to reduce that instability. instead of every project hand-building fragile runtime hooks, bunook gives you consistent names, return shapes, cleanup, diagnostics, timeout behavior, and synthetic tests.

## install

```bash
npm install bunook
```

## how it works & motivation

bundlers create a runtime function that knows about module factories, loaded module cache entries, async chunks, public paths, and helper methods. application code usually never exposes that runtime. if you need to inspect a generated module graph from the outside, you have to capture or provide the runtime first.

bunook gives you a stable typed layer over unstable generated internals:

- `createBunook` creates a session with capture, runtime selection, search, wait, loading, and disposal
- `installCapture` observes runtime registration and stores accepted runtimes in a registry
- `Filters` describes the export shape or source pattern you want
- `find`, `findAll`, `findBulk`, `findOrThrow`, and `findWithMeta` search loaded module exports
- `waitFor` and `waitForWithMeta` subscribe to future modules when a lazy chunk has not loaded yet
- `loadChunks` and `loadChunkEntry` ask the runtime to load code
- `lazyProxy` and `lazyFunction` defer lookups until the first real access
- `bunook/core` exposes lower-level runtime and factory tools
- `bunook/testing` exposes deterministic synthetic runtimes for contract tests

the important idea is that you search by behavior and shape, not by generated module id.

## compared to moduleRaid

moduleRaid is useful when you want a tiny scanner for modules that are already loaded. bunook has a wider scope: it captures runtimes, observes factories, waits for lazy modules, loads chunks, and gives you typed fixtures so your filters can be tested before you run them in a real app.

| capability | moduleRaid | bunook |
| --- | --- | --- |
| find loaded exports | yes | yes |
| inspect factories before execution | limited/manual | yes |
| wait for lazy modules | manual | yes |
| load chunks by id | manual | yes |
| typed api | limited | yes |
| synthetic webpack fixtures | no | yes |

## how to use

### create a session

`createBunook` is the normal entry point. it owns capture and gives you helper methods bound to the active runtime.

```typescript
import { createBunook, Filters } from "bunook";

const bunook = createBunook();

await bunook.waitForRuntime({ timeoutMs: 5000 });

const auth = bunook.findOrThrow(
  Filters.props("getToken", "isAuthenticated")
);

const userStore = await bunook.waitFor(
  Filters.props("getCurrentUser", "getUser"),
  { timeoutMs: 5000 }
);

bunook.dispose();
```

### capture manually

use `installCapture` directly when you want to manage runtime registries yourself.

```typescript
import { Filters, find, installCapture } from "bunook";

const capture = installCapture({
  metadata: { target: "main-app" }
});

const runtime = capture.registry.getActive();

if (runtime) {
  const dispatcher = find(runtime, Filters.props("dispatch", "subscribe"));
  console.log(dispatcher);
}

capture.dispose();
```

### capture from a chunk array

some runtimes expose a global chunk array. use `captureFromChunkArray` when you have access to that array and want to trigger a runtime callback.

```typescript
import { installCapture } from "bunook";

const capture = installCapture({
  methods: ["chunk-array"],
  chunkGlobal: window.webpackChunkApp
});

capture.captureFromChunkArray();

const runtime = capture.registry.getActive();
```

if you already have a runtime factory in a test or adapter, pass it directly.

```typescript
capture.captureFromChunkArray(() => webpackRequire);
```

### search loaded exports

`find` returns the first matching value. `findWithMeta` returns where it came from.

```typescript
import { Filters, find, findAll, findBulk, findWithMeta } from "bunook";

const dispatcher = find(runtime, Filters.props("dispatch", "subscribe"));

const match = findWithMeta(runtime, Filters.props("open", "close"));
console.log(match?.moduleId, match?.value);

const cssModules = findAll(runtime, Filters.css("container", "button"));

const [router, store, modal] = findBulk(runtime, [
  Filters.props("push", "replace"),
  Filters.props("getState", "subscribe"),
  Filters.source("openModal")
]);
```

### map css modules

```typescript
import { Filters, find, mapCssClasses } from "bunook";

const module = find(runtime, Filters.css("container", "button"));

if (module && typeof module === "object") {
  const classes = mapCssClasses(module as Record<string, unknown>, ["container", "button"]);
  console.log(classes.container, classes.button);
}
```

### wait for lazy exports

`waitFor` resolves to the matching value. `waitForWithMeta` resolves to the module id and value.

```typescript
import { Filters, waitFor, waitForWithMeta } from "bunook";

const component = await waitFor(
  runtime,
  Filters.reactComponentSource("SettingsPanel"),
  { timeoutMs: 5000 }
);

const match = await waitForWithMeta(runtime, Filters.props("openModal"));
console.log(match.moduleId, match.value);
```

use an abort signal when the wait belongs to a UI lifecycle.

```typescript
const controller = new AbortController();

const pending = waitFor(runtime, Filters.source("SettingsPanel"), {
  signal: controller.signal
});

controller.abort();
await pending.catch(() => null);
```

### load chunks

```typescript
import { loadChunkEntry, loadChunks } from "bunook";

await loadChunks(runtime, ["settings", "profile"], {
  timeoutMs: 8000
});

const result = await loadChunkEntry(runtime, ["settings"], "settings-entry");
console.log(result.entryModuleId, result.exports);
```

### core factory tools

`bunook/core` contains the lower-level runtime and factory APIs.

```typescript
import { Filters } from "bunook";
import { loadSourceDerivedChunkEntry, searchFactories } from "bunook/core";

const factories = searchFactories(runtime, ["SettingsPanel"]);

const derived = await loadSourceDerivedChunkEntry(runtime, {
  sourceMatcher: "SettingsPanel",
  chunkPattern: /chunk:\s*["']([^"']+)["']/,
  entryPattern: /entry:\s*["']([^"']+)["']/
});

const componentFactories = searchFactories(runtime, [
  Filters.reactComponentSource("useLayoutEffect")
]);

console.log(factories, derived.exports, componentFactories);
```

### lazy values

```typescript
import { Filters, find, lazyFunction, lazyProxy } from "bunook";

const api = lazyProxy(() => {
  const value = find(runtime, Filters.props("request"));
  if (!value) throw new Error("api not loaded");
  return value as { request(path: string): Promise<unknown> };
});

const openPanel = lazyFunction(() => {
  const value = find(runtime, Filters.props("openPanel"));
  if (typeof value !== "function") throw new Error("panel opener not loaded");
  return value as (id: string) => void;
});
```

### build a test runtime

`bunook/testing` gives you deterministic fixtures for the unstable thing you are accessing.

```typescript
import { Filters, findOrThrow } from "bunook";
import { createRuntimeRegistry } from "bunook/core";
import { createSyntheticRuntime } from "bunook/testing";

const synthetic = createSyntheticRuntime({
  modules: {
    store: {
      exports: {
        default: {
          getState() {
            return { ready: true };
          },
          subscribe() {
            return () => {};
          }
        }
      }
    }
  }
});

synthetic.require("store");

const registry = createRuntimeRegistry();
const runtime = registry.registerRuntime(synthetic.require);
const store = findOrThrow(runtime, Filters.props("getState", "subscribe"));

console.log(store);
```

## api reference

### createBunook

creates a session. use this first unless you need lower-level control.

### installCapture

installs a capture controller and returns `{ registry, captureFromChunkArray, dispose }`.

### Filters

returns predicates that work with search and wait APIs.

```typescript
Filters.props("dispatch", "subscribe");
Filters.source("createElement", /displayName:\s*"Panel"/);
Filters.reactComponentSource("SettingsPanel");
Filters.css("container", "selected");
Filters.storeName("UserStore");
Filters.storeClassName("UserStore");
Filters.and(Filters.props("open"), Filters.source("modal"));
Filters.or(Filters.props("open"), Filters.props("show"));
Filters.not(Filters.source("deprecated"));
```

### find / findAll / findBulk / findOrThrow / findWithMeta

search loaded exports.

### waitFor / waitForWithMeta

wait for loaded or future exports.

### loadChunks / loadChunkEntry

load runtime chunks and optionally execute the entry module.

### lazyProxy / lazyFunction

defer lookup until first access.

### bunook/core

exports `createRuntimeRegistry`, `evaluateRuntimeCandidate`, `observeRuntimeFactories`, `searchFactories`, `findFactoryId`, `findFactory`, and `loadSourceDerivedChunkEntry`.

### bunook/testing

exports `createSyntheticRuntime` for deterministic contract tests.
