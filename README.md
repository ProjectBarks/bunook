# Bunook

Bunook is a TypeScript toolkit for hacking runtime bundles and orchestrating module hooks.

The current focus is webpack runtime discovery: finding active runtime require functions, observing module factories, searching loaded exports, waiting for lazy modules, and loading chunks by entry point.

## Install

```sh
npm install bunook
```

## Docs

The public docs site is deployed with GitHub Pages:

https://projectbarks.github.io/bunook/

## Repository Layout

- `src/`: TypeScript implementation modules.
- `test/contracts/`: behavior-focused contract tests.
- `test/fixtures/`: generated webpack runtime fixtures.
- `site/`: GitHub Pages docs site.
- `internal_docs/`: private planning and specification notes, intentionally ignored by git.
