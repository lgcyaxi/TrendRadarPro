# TrendRadarPro

**从热榜到可查询的个人趋势档案。** 聚合热榜与 RSS，在自己的看板里追踪变化，也可以让 LLM 帮你配置和查询。

[![License: AGPL-3.0-only](https://img.shields.io/badge/license-AGPL--3.0--only-blue.svg)](LICENSE)
[![Container image workflow](https://github.com/lgcyaxi/TrendRadarPro/actions/workflows/image.yml/badge.svg)](https://github.com/lgcyaxi/TrendRadarPro/actions/workflows/image.yml)
[![Star History](https://img.shields.io/badge/Star-History-yellow)](https://star-history.com/#lgcyaxi/TrendRadarPro&Date)

[English](README-EN.md) · [快速部署](#快速部署) · [用 LLM 配置](#用-llm-配置) · [MCP 自然语言查询](#mcp-自然语言查询) · [文档](#文档)

![TrendRadarPro 只读看板概览，展示来源分布、热点变化和示例摘要](docs/images/dashboard-overview.webp)

<sub>截图来自真实界面，标题、来源、数据和摘要均为虚构示例。</sub>

## 你可以做什么

- **看变化，不只看榜单**：查看来源覆盖、上升热点和新增条目，按日、周、月浏览趋势；在管理控制台搜索历史新闻。
- **把关注点交给雷达**：用关键词组织报告，也可选择启用 AI 分析和通知。摘要与排名是阅读线索，请回到原始来源核实。
- **选择适合自己的部署**：Docker/NAS 或 Node.js 本地运行交互看板；GitHub Actions + Pages 发布静态报告。可选 WebDAV 备份 SQLite 历史。
- **分开阅读与管理**：review 看板不开放配置和数据库管理接口；admin 独立运行，配置和数据库写入各需显式授权。

![按周查看趋势、上升排名和新增条目](docs/images/dashboard-weekly.webp)

## 用 LLM 配置

不必从空白 YAML 开始。[配置提示词与格式参考](docs/llm-config.md)可复制给任意免费聊天模型：描述关注主题、数据源和时区，审阅返回的文件后，在构建好的项目根目录运行：

```bash
node packages/cli/dist/index.js config validate
```

这是**离线格式校验**，不证明数据源可访问或通知能够送达。不要把密钥、令牌、Webhook、私人订阅地址或其他敏感信息发给模型；敏感值留在本机。

已有 [TrendRadar](https://github.com/sansan0/TrendRadar) 关键词文件？本项目支持直接读取当前 `keywords.txt` 语法，包括 `/正则/ => 显示名`、`[组别名]` 和 `关键词 => 别名`。复制前请审阅已有配置，详见[配置指南](docs/config-guide.md)。

## MCP 自然语言查询

本地 stdio MCP 服务让兼容客户端查询已采集的热榜历史：按标题、日期范围、平台 ID 搜索和分页，或按日统计匹配数量。也可读取配置、预览更改；**写配置和关键词默认关闭**，仅在信任客户端并显式启用后可用。搜索和统计不包含 RSS。

例如：让客户端“查找某个主题过去一周的热榜，按平台分批列出，并统计每天的数量”。先构建并采集数据，再按 [MCP 配置与权限说明](docs/mcp.md)连接客户端。

![管理控制台中的历史新闻标题搜索示例](docs/images/dashboard-search.webp)

## 快速部署

先获取本仓库源码并进入项目目录。详细要求、更新、备份和安全边界见[部署指南](docs/deployment.md)。

### Docker / NAS：源码构建

安装 Docker 和 Compose，在源码根目录执行：

```bash
export TRENDRADAR_API_TOKEN="$(openssl rand -hex 32)"
export TRENDRADAR_ADMIN_TOKEN="$(openssl rand -hex 32)"
docker compose up -d --build
```

在同一终端用 `http://127.0.0.1:3000/?token=<TRENDRADAR_API_TOKEN的值>` 打开 review 看板。妥善保存令牌，不要提交；默认只监听本机。数据保存在 `output/news/`。不想本地构建也可以用预构建镜像 `ghcr.io/lgcyaxi/trendradarpro`（amd64/arm64），见[部署指南](docs/deployment.md#预构建镜像)。

### 本地 Node.js 22

安装 Node.js 22（22.18 或更新的 22.x）、Corepack 和 pnpm，在源码根目录执行：

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm build
pnpm start
pnpm serve
```

`start` 抓取并生成报告，`serve` 在 `http://127.0.0.1:3000` 启动看板；持续调度可另开终端运行 `pnpm daemon`。未设置口令时只在本机访问。

### GitHub Actions + Pages：静态报告

1. Fork 本仓库并启用 Actions；在 Settings → Pages 中将 Source 设为 **GitHub Actions**。
2. 在 Actions 手动运行 **TrendRadar**，完成后打开 Pages 地址。可选设置 repository variable `TRENDRADAR_PAGES_ENABLED=true` 开启计划任务。
3. 可选配置 WebDAV（例如坚果云、Synology WebDAV Server）的三个 `TRENDRADAR_WEBDAV_*` secrets，工作流抓取前恢复、生成报告后备份历史。已在 Apache mod_dav 上测试；坚果云、群晖等其他 WebDAV 服务欢迎反馈；详见[部署说明](docs/deployment.md#github-actions--pages公开静态报告)。

Pages 是**公开静态报告**，不是交互看板或后台；只发布愿意公开的数据。Actions cache 可能被回收，不是备份；WebDAV 快照只包含 SQLite，不包含报告文件。

## 文档

[快速开始](docs/quickstart.md) · [部署与备份](docs/deployment.md) · [配置指南](docs/config-guide.md) · [LLM 配置](docs/llm-config.md) · [MCP](docs/mcp.md) · [AI 分析](docs/ai.md) · [通知](docs/notification.md)

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=lgcyaxi/TrendRadarPro&type=Date)](https://star-history.com/#lgcyaxi/TrendRadarPro&Date)

## 致谢与许可

TrendRadarPro 是受 [sansan0/TrendRadar](https://github.com/sansan0/TrendRadar) 启发的 TypeScript 重写。感谢上游项目及其贡献者；归属说明见 [NOTICE](NOTICE)，依赖许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。本项目以 [AGPL-3.0-only](LICENSE) 许可发布。外部服务和数据适用各自的条款。
