# 快速开始

选择一条路径，按[部署教程](deployment.md)操作：

- **Docker 源码构建**：适合持续运行；数据留在本机 `output/news/`。
- **预构建镜像**：`ghcr.io/lgcyaxi/trendradarpro`（amd64/arm64），用法见[部署教程](deployment.md#预构建镜像)。
- **本地 Node.js 22**：安装依赖并构建，运行一次或启动 daemon；数据留在本机 `output/news/`。
- **GitHub Actions + Pages**：Fork 后将 Pages Source 设为 GitHub Actions，再手动运行 TrendRadar；报告及其数据**公开**，Actions 缓存可能被回收，不能当备份。

本地数据默认不自动清理；手动清理默认保留 30 天。各路径的更新、备份与隐私限制见[部署教程](deployment.md)。需要调整时查看[配置](llm-config.md)和 [LLM/MCP](mcp.md)。
