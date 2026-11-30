# TrendRadarPro Agent Rules

TrendRadarPro is a TypeScript trending-news monitor with a CLI daemon, report generator, dashboard, and MCP server.

## Public never-touch list

- Credentials, `.env*`, tokens, cookies, webhooks, and API keys.
- `output/**`, SQLite databases, WAL files, and user-generated reports.
- Unrelated formatting, dependencies, generated artifacts, or user work.

## Dispatch table

| Situation | Read |
| --- | --- |
| Editing, testing, committing, or preparing a PR | [docs/agents/workflow.md](docs/agents/workflow.md) |
| Understanding execution flow or choosing a module | [docs/agents/code-index.md](docs/agents/code-index.md) |
| Naming, layout, documentation, or versioning | [docs/agents/conventions.md](docs/agents/conventions.md) |
| Runtime diagnosis, storage or data meaning | [docs/agents/architecture.md](docs/agents/architecture.md) |
| Implementing or installing plugins | [docs/agents/plugins.md](docs/agents/plugins.md) |
| Deployment verification or release preparation | [docs/agents/release.md](docs/agents/release.md) |
| A consequentially ambiguous request | [docs/agents/clarification.md](docs/agents/clarification.md) |

`.agents/` exists only on the maintainer's private line; when present, read `.agents/index.md` first; it takes precedence.
