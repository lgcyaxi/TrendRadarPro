# Conventions

Guide version 1.2 — workflow adoption

Open this file when choosing names, paths, documentation, or version behavior.

## Jump list

- [Layout](#layout)
- [Naming](#naming)
- [Documentation](#documentation)
- [Known issues](#known-issues)

## Layout

- Runtime source belongs under the relevant `packages/<workspace>/src/`.
- Tests live beside their module under `__tests__/`.
- Checked-in defaults belong under `config/`.
- Generated build output stays in each package's `dist/`.
- Runtime user data is never committed.

## Naming

- TypeScript exports use PascalCase for types/classes and camelCase for values.
- Tests are named `<unit>.test.ts`.
- Configuration fields remain snake_case in YAML and camelCase after loading.
- Environment overrides use the `TRENDRADAR_` prefix.

## Documentation

- Public docs separate deployment/use from development.
- Deployment docs may describe only paths represented by current source, Compose, workflows, and tests.
- Historical design material is not a support promise.
- AI documentation distinguishes implemented behavior from unimplemented configuration fields.

## Known issues

- Node.js 22 is required, 22.18 or later because tsup 9 asks for it; Node 26 currently fails to compile the pinned native SQLite dependency.
- Complete workspace tests require a prior workspace build.
- Full-repository Biome cleanup is intentionally separate from scoped changes.
