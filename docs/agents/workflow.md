# Workflow

Guide version 1.2 — workflow adoption

Open this file before editing code, running verification, committing, or preparing a pull request.

## Jump list

- [Change boundaries](#change-boundaries)
- [Verification](#verification)
- [Commits](#commits)
- [Pull-request checklist](#pull-request-checklist)

## Change boundaries

- Keep one complete, reviewable change in scope.
- Preserve unrelated work and generated runtime data.
- Treat security, schema, storage, network, and configuration behavior as high-risk surfaces.
- Add or update focused tests with behavior changes.

## Verification

Run from the repository root:

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

Build before the complete workspace test suite because MCP imports the built core package entrypoint.

For a scoped source change, run Biome on changed JSON/TypeScript files:

```bash
pnpm exec biome check <changed-files>
```

Do not reformat unrelated files. Full-repository lint cleanup is a separate maintenance change.

## Commits

Use conventional types: `feat`, `fix`, `chore`, `docs`, `refactor`, `perf`, `build`, `ci`, `test`.

One verified change per commit, with a concise imperative subject and no chore commit that merely re-fixes the same work.

## Pull-request checklist

- [ ] Focused tests cover the behavior change.
- [ ] `pnpm build` passes.
- [ ] `pnpm test` passes.
- [ ] Changed JSON/TypeScript files pass targeted Biome checks.
- [ ] `git diff --check` passes.
- [ ] Security-sensitive behavior has explicit failure-path tests.
- [ ] Public documentation describes only supported deployment paths.
