# Contributing to ClickFlow

## Prerequisites

- Node.js 22+
- [pnpm](https://pnpm.io) 10+

```bash
pnpm install
```

## Workflow

- Create a branch for each change: `git checkout -b feat/your-feature` (or `fix/...`, `docs/...`).
- Write commit messages as Conventional Commits: `feat:`, `fix:`, `docs:`, `test:`, `chore:`.
- Before finishing, run the full check:

```bash
pnpm lint
pnpm typecheck
pnpm test
```

Keep pull requests small and describe what changed and why.

By submitting a contribution you agree that it is licensed under the [MIT License](./LICENSE).
