## warning

bunook gives you a stable, tested interface for working with bundler internals.

webpack and the target application can still change outside bunook's control. bunook reduces that risk by centralizing capture, search, waiting, chunk loading, diagnostics, cleanup, and tests behind one api.

bunook is the stable interface. the moving part is the generated bundle you are inspecting. even a hand-built adapter would have the same external instability if it depended on generated runtime shapes.

## install

```bash
npm install bunook
```

## how it works & motivation

by default, you cannot access generated bundle internals.

bundlers create a runtime function that knows about module factories, module cache entries, async chunks, public paths, and small helper methods. application code usually never exposes that runtime. if you need to inspect a generated module graph from the outside, you have to capture the runtime first.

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

```typescript
import { createBunook, Filters } from "bunook";

const bunook = createBunook();

await bunook.waitForRuntime();

const store = bunook.findOrThrow(
  Filters.props("getState", "subscribe")
);

bunook.dispose();
```

here, `Filters.props("getState", "subscribe")` is more stable than a module id because the module id can change after every build.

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

we recommend installing bunook before the target runtime registers modules.

in a browser page, run capture setup before the app bundle executes. in a userscript or injected script, that usually means injecting at document start. in a controlled test, you can use `createSyntheticRuntime` from `bunook/testing` instead of a real browser bundle.

### create a session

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

### capture a runtime

`installCapture` creates a controller. the controller owns a runtime registry and a cleanup function.

```typescript
import { Filters, find, installCapture } from "bunook";

const diagnostics: unknown[] = [];

const capture = installCapture({
  diagnostics,
  metadata: {
    target: "main-app"
  }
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
  }
});
```

### search loaded exports

`find` returns the first matching export. by default, bunook checks both the top-level module export and nested named exports.

```typescript
import { Filters, find, findAll, findBulk, findWithMeta } from "bunook";

const dispatcher = find(runtime, Filters.props("dispatch", "subscribe"));

const match = findWithMeta(runtime, Filters.props("open", "close"));
console.log("matched module", match?.moduleId, match?.value);

const cssModules = findAll(runtime, Filters.css("container", "button"));

const [router, store, modal] = findBulk(runtime, [
  Filters.props("push", "replace"),
  Filters.props("getState", "subscribe"),
  Filters.source("openModal")
]);
```

### map css modules

`mapCssClasses` turns stable class fragments into generated class names.

```typescript
import { Filters, find, mapCssClasses } from "bunook";

const module = find(runtime, Filters.css("container", "button"));

if (module && typeof module === "object") {
  const classes = mapCssClasses(module as Record<string, unknown>, ["container", "button"]);
  console.log(classes.container, classes.button);
}
```

### wait for lazy exports

`waitFor` first checks loaded modules. if nothing matches, it subscribes to future module execution.

```typescript
import { Filters, waitFor, waitForWithMeta } from "bunook";

const component = await waitFor(runtime, Filters.reactComponentSource("SettingsPanel"), {
  timeoutMs: 5000
});

const match = await waitForWithMeta(runtime, Filters.props("openModal"));
console.log(match.moduleId, match.value);
```

you can also pass a prop name or list of prop names directly.

```typescript
const store = await waitFor(runtime, ["getState", "subscribe"]);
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

`loadChunks` calls the runtime chunk ensure function for each chunk id.

```typescript
import { loadChunkEntry, loadChunks } from "bunook";

await loadChunks(runtime, ["settings", "profile"], {
  timeoutMs: 8000
});

const result = await loadChunkEntry(runtime, ["settings"], 7421);

console.log(result.entryModuleId, result.exports);
```

### core factory tools

use `bunook/core` when you need lower-level runtime and factory APIs.

```typescript
import { Filters } from "bunook";
import { loadSourceDerivedChunkEntry, searchFactories } from "bunook/core";

const factories = searchFactories(runtime, ["SettingsPanel"]);

const derived = await loadSourceDerivedChunkEntry(runtime, {
  sourceMatcher: "SettingsPanel",
  chunkPattern: /chunks:\s*\[([^\]]+)\]/,
  entryPattern: /entry:\s*["']([^"']+)["']/,
  parseChunkIds(match) {
    return match[1].split(",").map((value) => value.trim().replaceAll("\"", ""));
  }
});

const componentFactories = searchFactories(runtime, [
  Filters.reactComponentSource("useLayoutEffect")
]);

console.log(factories, derived.exports, componentFactories);
```

### lazy values

`lazyProxy` is useful when the value may not be loaded until a caller actually touches it.

```typescript
import { Filters, find, lazyFunction, lazyProxy } from "bunook";

const router = lazyProxy(() => {
  const value = find(runtime, Filters.props("push", "replace"));
  if (!value) throw new Error("router not loaded");
  return value as { push(path: string): void; replace(path: string): void };
});

const openPanel = lazyFunction(() => {
  const value = find(runtime, Filters.props("openPanel"));
  if (typeof value !== "function") throw new Error("panel opener not loaded");
  return value as (id: string) => void;
});
```

### build a test runtime

`createSyntheticRuntime` gives you a deterministic module graph for tests, examples, and adapter development.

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

returns predicates that work with `find`, `findAll`, `findBulk`, and `waitFor`.

```typescript
import { Filters } from "bunook";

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

wait for a loaded or future export.

### loadChunks / loadChunkEntry

load runtime chunks and optionally execute the entry module.

### lazyProxy / lazyFunction

defers lookup until first access.

### bunook/core

exports `createRuntimeRegistry`, `evaluateRuntimeCandidate`, `observeRuntimeFactories`, `searchFactories`, `findFactoryId`, `findFactory`, and `loadSourceDerivedChunkEntry`.

### bunook/testing

exports `createSyntheticRuntime` for deterministic contract tests.
