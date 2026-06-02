# Bunook

Bunook is a TypeScript toolkit for runtime bundle discovery and hook orchestration.

The current focus is webpack runtime discovery: finding active runtime require functions, observing module factories, searching loaded exports, waiting for lazy modules, and loading chunks by entry point.

## Repository Layout

- `src/`: TypeScript implementation modules.
- `test/contracts/`: behavior-focused contract tests.
- `test/fixtures/`: generated webpack runtime fixtures.
- `internal_docs/`: private planning and specification notes, intentionally ignored by git.
