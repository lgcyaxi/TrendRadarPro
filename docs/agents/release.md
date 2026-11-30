# Release checks

Guide version 1.2 — workflow adoption. Open when preparing a distributable build.

## Jump list

- [Support](#support)
- [Artifacts](#artifacts)

## Support

Local Node 22 and Docker support the interactive dashboard; Pages supports static reports. S3/R2 and sources without verified endpoints are not supported claims. For future S3 work, use a local compatible service for contract tests, then verify a real provider before claiming compatibility.

## Artifacts

- Run build/tests and targeted lint. Validate Compose with dummy tokens, never render live secret-bearing configuration into logs.
- Run `node --test scripts/assemble-pages.test.mjs`. Assembly allowlists dated HTML, report data JSON, Markdown and text, plus the report CSS, and fails on no reports. All published report data is public; review it before publication.
- Actions is opt-in via workflow_dispatch or TRENDRADAR_PAGES_ENABLED. Cache eviction can lose history. Live Pages acceptance is separate from artifact checks.
- Preserve LICENSE, attribution and notices when creating a new initial commit. A new history does not remove license obligations.
- Inspect actual artifacts including hidden files and symlinks. `scripts/check-agent-boundary.mjs` must pass on the release tree.
