# Code Index

Guide version 1.2 — workflow adoption

Open this file to understand how a run executes and where a change belongs.

## Jump list

- [Package map](#package-map)
- [Execution flow](#execution-flow)
- [Extension points](#extension-points)

## Package map

```text
packages/core/        shared config, storage, crawler, ranking, AI, reporting, notification, web API
packages/cli/         Commander entrypoints, scheduler, daemon, dashboard command
packages/mcp-server/  MCP tools and resources
config/               checked-in defaults
docs/                 deployment, configuration, and development documentation
```

## Execution flow

```text
config/*.yaml + TRENDRADAR_* environment
  → CLI command
  → provider crawler or RSS fetcher
  → SQLite repositories
  → ranking/frequency analysis
  → optional AI provider
  → report generator
  → notification dispatcher
```

The dashboard is a separate long-running `serve` process over the same SQLite database. The daemon exposes its own health endpoint.

## Extension points

- `packages/core/src/crawler/providers.ts` — source providers such as NewsNow and OmniTrends.
- `packages/core/src/notify/channels/*` — notification transports.
- `packages/core/src/plugin/*` — runtime plugin registration and lifecycle.
- `packages/cli/src/plugin-crawl.ts` — bounded plugin collection and item validation.
- `packages/cli/src/breakout-alert.ts` — opt-in per-channel deduplicated alerts.
- `packages/core/src/ranking/breakout.ts` — snapshot-over-snapshot climbers and new entries.
- `packages/core/src/report/sections/*` — report regions.
- `packages/core/src/config/schemas.ts` — validated configuration contracts.

When adding a path named here, update this page and the boundary check together.
