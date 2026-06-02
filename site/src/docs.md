## warning

this is not a stable platform api.

bundlers can change runtime internals at any time. bunook gives you sharp tools for observing generated bundles, but you should still guard every hook with feature checks and dispose anything you attach.

## install

```bash
npm install bunook
```

## motivation

by default, you cannot access generated bundle internals.

bunook hooks the runtime, tracks module factories, and lets you search exports without relying on source code. this is useful when the public surface is too small, the module graph is lazy, or the thing you need only exists after a chunk loads.

it does not patch application source. it does not need stable module ids. it treats the runtime as the boundary.

## usage

### capture a runtime

register the runtime once, then keep the returned handle for cleanup.

```ts
const handle = captureRuntime(runtime);
```

### find loaded exports

search exports by shape instead of relying on a generated module id.

```ts
const store = findExport((value) => hasProps(value, ["getState", "subscribe"]));
```

### wait for lazy exports

wait for future modules when the target lives behind a lazy chunk.

```ts
const component = await waitForExport((value) => hasDisplayName(value, "Panel"));
```

### load chunks

ask an adapter to load an entry point, then let normal runtime observation pick up the new factories.

```ts
await loadChunk(runtime, "settings");
```

## api

### captureRuntime

captures a bundle runtime and records factories, cache entries, chunk loaders, and disposal state.

### findExport

returns the first loaded export that matches a predicate.

### findAllExports

returns every loaded export that matches a predicate.

### waitForExport

resolves when a future export matches a predicate. use a timeout or abort signal when the target might never load.

### loadChunk

delegates chunk loading to a runtime adapter and observes whatever the runtime registers.

### createTestRuntime

creates a deterministic runtime for tests, examples, and adapter development.
