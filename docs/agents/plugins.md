# Plugin contracts

Guide version 1.2 — workflow adoption. Open before developing, installing or diagnosing plugins.

## Jump list

- [Contract](#contract)
- [Installation](#installation)
- [Validation](#validation)

## Contract

Source: `packages/core/src/plugin/`. Export createPlugins(config), returning objects with unique meta.name, version, type, initialize and appropriate operation. Implementations live in separate repositories.

Notification and crawler extensions are consumed by CLI runtime. AI-provider/reporter types remain declarations without runtime selection. No list_plugins MCP tool is promised.

Plugin entries select package, optional enable names and config. YAML keys are camelized recursively; dotted mapping values preserve original JSON field names. Environment placeholders are not generally interpolated: plugins explicitly read named variables.

Crawler receives limit and cancellation signal. Host caps and validates batches, namespaces source IDs, stamps crawl time and isolates source errors. Use ctx.fetch for bounded body, timeout and private-address opt-in. Disable redirects for requests carrying authorization headers. No evaluated mapping expressions.

Notifications implement validateConfig and send; dispatcher handles chunks and intervals, not automatic delivery retries. Optional sendReport receives rich reports. Breakout alerts are separate bounded messages with persisted successful-delivery receipts.

## Installation

Build and pack in the plugin repository, install the tarball or extend the Docker image, then declare plugins.yaml. Record exact version/checksum. Explicit file URL entries may load a mounted built package. Never auto-download executable plugins from user-submitted URLs.

Do not put private repository paths or machine topology into public examples. Package installation, configuration and live upstream verification are separate gates.

## Validation

Test malformed JSON, timeout, cancellation, size bounds, duplicate identity, unsupported URLs, empty responses and partial failures. Verify host loading and actual SQLite persistence. Notification tests use mocks; live delivery requires an authorized recipient.

Xiaohongshu without a working endpoint is a configured adapter, not a verified live crawler. CLS can reuse cls-hot; avoid duplicate ingestion through two adapters.
