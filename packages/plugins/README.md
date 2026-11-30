# TrendRadar Pro — Plugin Directory

This directory serves as a reference location for plugin development.

**Important**: Actual plugin implementations should live in separate repositories (private or public), not in this open-source repo.

## Getting Started

See the [plugin contract](../../docs/agents/plugins.md).

## Plugin Protocol

The plugin protocol is defined in `packages/core/src/plugin/` and exported from `@trendradar/core`:

- `IPlugin` — Base protocol all plugins must implement
- `ICrawlerPlugin` — Data source / crawler extension
- `INotificationPlugin` — Notification channel extension
- `IAIProviderPlugin` — AI analysis provider extension
- `IReporterPlugin` — Report generator extension

## Loading Mechanism

Plugins are loaded via `dynamic import(packageName)` at runtime. Two sources are supported:

1. **Workspace submodule** (private plugins): Add to `pnpm-workspace.yaml`, declare as workspace dependency
2. **Published npm packages** (third-party plugins): Install via `pnpm add`

Both are configured in `config/plugins.yaml`.
