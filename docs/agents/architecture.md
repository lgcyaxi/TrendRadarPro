# Architecture and diagnosis

Guide version 1.2 — workflow adoption. Open when tracing a failure or changing runtime behavior.

## Jump list

- [Execution](#execution)
- [Data contracts](#data-contracts)
- [Diagnosis](#diagnosis)

## Execution

`packages/cli/src/runtime.ts` constructs config, clock, storage and plugins. Collection fetches NewsNow/OmniTrends/RSS and registered crawler plugins before synchronous SQLite transactions. Reports consume stored data, optional AI, then notifications. `serve` runs a separate Hono process. Pages publishes static reports only.

## Data contracts

- `packages/core/src/config/schemas.ts` owns YAML validation; types are derived and camelized. No S3/R2 backend exists.
- `domain/entities.ts` owns news and rank types. Rank is source-local, not globally comparable popularity.
- SQLite migrations use monotonic user_version. Validate fresh and existing-version upgrades.
- Breakout suppresses stale sources and first-observation signals. Missing items are not proof of disappearance: partial snapshots remain an interpretation limit.
- Alert receipts deduplicate successful delivery per channel across restart. Failed delivery retries; a crash between delivery and receipt can repeat a message. Use one daemon writer.
- AI snapshots persist; scheduled once_daily is distinct from manual and report generation. Week/month summaries are rolling 7/30-day windows, not calendar periods.
- Plugins are trusted executable code, not a sandbox. Only package-specific config and explicit host services go into initialization context.

## Diagnosis

Report symptom, command/route, data time, expected/actual result, owning module, test evidence and remaining uncertainty. Never paste complete live environment output or credentials.

Check server capabilities and authorization, not only hidden buttons. Reverse-proxy subpaths require correct API prefixes and separate token scopes. Health success does not prove all sources work; aggregators can share underlying sources.

Build before workspace tests. On the target Node 22 environment, native SQLite must pass a known insert/select round trip; an import alone is insufficient.
