# TrendRadarPro

**Turn trending news into a personal, searchable trend archive.** Bring hot lists and RSS together in your own dashboard, and let an LLM help you configure and query your radar.

[![License: AGPL-3.0-only](https://img.shields.io/badge/license-AGPL--3.0--only-blue.svg)](LICENSE)
[![Container image workflow](https://github.com/lgcyaxi/TrendRadarPro/actions/workflows/image.yml/badge.svg)](https://github.com/lgcyaxi/TrendRadarPro/actions/workflows/image.yml)
[![Star History](https://img.shields.io/badge/Star-History-yellow)](https://star-history.com/#lgcyaxi/TrendRadarPro&Date)

[中文](README.md) · [Quick start](#quick-start) · [Configure with an LLM](#configure-with-an-llm) · [Query with MCP](#query-with-mcp) · [Documentation](#documentation)

![TrendRadarPro review dashboard showing source coverage, rising stories and an example summary](docs/images/dashboard-overview.webp)

<sub>Screenshots show the real interface with fictional titles, sources, data and summary.</sub>

## What you can do

- **See movement, not just a list**: explore source coverage, rising stories and new entries; browse daily, weekly and monthly trends, and search news history in the admin console.
- **Follow what matters to you**: organize reports with keywords and optionally enable AI analysis and notifications. Summaries and rankings are leads for reading, not substitutes for checking original sources.
- **Deploy your way**: run an interactive dashboard locally with Docker/NAS or Node.js, or publish static reports with GitHub Actions + Pages. Optionally back up SQLite history over WebDAV.
- **Separate reading from administration**: the review console does not expose configuration or database management endpoints; admin runs separately, and configuration and database writes each require explicit permission.

![Weekly trends showing rising and new stories](docs/images/dashboard-weekly.webp)

## Configure with an LLM

You don't have to start with a blank YAML file. Copy the [configuration prompt and format reference](docs/llm-config.md) into any free chat LLM, describe your interests, sources and time zone, then review its proposed files. After building, run this from the project root:

```bash
node packages/cli/dist/index.js config validate
```

This is an **offline format check**; it does not prove sources are reachable or notifications will arrive. Never send keys, tokens, webhooks, private feed addresses or other sensitive information to a model. Keep secrets on your own machine.

Already have a [TrendRadar](https://github.com/sansan0/TrendRadar) keyword file? This project reads the current `keywords.txt` syntax directly, including `/regex/ => display name`, `[group alias]` and `keyword => alias`. Review your existing configuration before copying it; see the [configuration guide](docs/config-guide.md).

## Query with MCP

The local stdio MCP server lets compatible clients query collected hot-list history: search titles with date ranges and platform IDs, paginate results, or count matches by day. Clients can also read configuration and preview changes. **Configuration and keyword writes are off by default** and require explicit opt-in for a trusted client. Search and counts do not include RSS.

For example, ask a client to “find last week's hot-list stories on a topic, list them by platform in batches, and count them by day.” Build the project and collect data first, then follow the [MCP setup and permissions guide](docs/mcp.md).

![Example news-title history search in the admin console](docs/images/dashboard-search.webp)

## Quick start

Get this repository's source and enter the project directory first. For prerequisites, upgrades, backup and security boundaries, see the [deployment guide](docs/deployment.md).

### Docker / NAS: build from source

Install Docker and Compose, then run from the source root:

```bash
export TRENDRADAR_API_TOKEN="$(openssl rand -hex 32)"
export TRENDRADAR_ADMIN_TOKEN="$(openssl rand -hex 32)"
docker compose up -d --build
```

In the same terminal, open the review dashboard at `http://127.0.0.1:3000/?token=<value of TRENDRADAR_API_TOKEN>`. Keep the tokens private and do not commit them. Services bind to localhost by default; data is stored in `output/news/`. To skip the local build, use the prebuilt image `ghcr.io/lgcyaxi/trendradarpro` (amd64/arm64); see the [deployment guide](docs/deployment.md#预构建镜像).

### Local Node.js 22

Install Node.js 22 (22.18 or a later 22.x), Corepack and pnpm, then run from the source root:

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm build
pnpm start
pnpm serve
```

`start` collects news and generates a report; `serve` starts the dashboard at `http://127.0.0.1:3000`. For continuous scheduling, run `pnpm daemon` in another terminal. Without a token, access it only locally.

### GitHub Actions + Pages: static reports

1. Fork this repository and enable Actions. Under Settings → Pages, set Source to **GitHub Actions**.
2. Run **TrendRadar** manually from Actions and open the Pages URL when it finishes. Optionally set the repository variable `TRENDRADAR_PAGES_ENABLED=true` to enable scheduled runs.
3. Optionally configure the three `TRENDRADAR_WEBDAV_*` secrets for WebDAV (for example Jianguoyun or Synology WebDAV Server). The workflow restores history before collection and backs it up after report generation. Tested against Apache mod_dav; feedback on Jianguoyun, Synology and other WebDAV services is welcome. See the [deployment guide](docs/deployment.md#github-actions--pages公开静态报告).

Pages serves a **public static report**, not the interactive dashboard or admin console; publish only data you are comfortable making public. Actions cache can be evicted and is not a backup. A WebDAV snapshot contains SQLite history only, not report files.

## Documentation

Detailed guides are currently in Chinese.

[Quick start](docs/quickstart.md) · [Deployment and backup](docs/deployment.md) · [Configuration](docs/config-guide.md) · [LLM configuration](docs/llm-config.md) · [MCP](docs/mcp.md) · [AI analysis](docs/ai.md) · [Notifications](docs/notification.md)

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=lgcyaxi/TrendRadarPro&type=Date)](https://star-history.com/#lgcyaxi/TrendRadarPro&Date)

## Credits and license

TrendRadarPro is a TypeScript rewrite inspired by [sansan0/TrendRadar](https://github.com/sansan0/TrendRadar). Thanks to the upstream project and its contributors. See [NOTICE](NOTICE) for attribution and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for dependency licenses. This project is licensed under [AGPL-3.0-only](LICENSE). External services and data have their own terms.
