# 部署

选择一种方式即可。默认配置在 `config/`，数据在 `output/news/`。请勿把密钥或私人数据提交到仓库；参见[配置](llm-config.md)和 [LLM/MCP](mcp.md)。

## Docker：从源码构建（现在可用）

在源码根目录安装 Docker 和 Compose，然后执行：

```bash
export TRENDRADAR_API_TOKEN="$(openssl rand -hex 32)"
export TRENDRADAR_ADMIN_TOKEN="$(openssl rand -hex 32)"
docker compose up -d --build
```

在同一终端用 `http://127.0.0.1:3000/?token=<TRENDRADAR_API_TOKEN的值>` 打开只读看板。令牌不要分享或提交；需要重启时重新设置相同令牌，或在本机私密保存。健康检查：`curl http://127.0.0.1:3001/health`。停止：`docker compose down`。

宿主机 `output/news/` 保存 SQLite 和报告，`config/` 保存配置。默认只监听本机；远程访问需要安全的代理和访问控制。默认 30 天是手动执行 `db cleanup` 时的保留期限，不是自动备份或自动清理。更新时更新源码后重跑 `docker compose up -d --build`，保留 `config/` 和 `output/`。

Docker/NAS 可使用 WebDAV 做异地 SQLite 备份：配置[备份环境变量](config-guide.md#环境变量速查)，在运行该容器的环境中执行 `node packages/cli/dist/index.js backup push`；恢复前停止所有使用数据库的进程，在数据目录为空时执行 `backup pull`，现有数据库须显式加 `--force`，存在 WAL/SHM 文件时先处理并确认无进程使用数据库。推送使用 SQLite 一致性快照，不包含报告文件；请另行保存报告。使用 HTTPS，并把服务器目录当作敏感数据保护。以上容器命令需在容器内运行且注入备份环境变量。

## 预构建镜像

镜像发布在 `ghcr.io/lgcyaxi/trendradarpro`，支持 amd64 和 arm64。取得源码中的 `config/` 和 `docker/compose.image.yml`，在源码根目录执行：

```bash
export TRENDRADAR_IMAGE=ghcr.io/lgcyaxi/trendradarpro:latest # 或固定版本，如 :v0.1.1
export TRENDRADAR_API_TOKEN="$(openssl rand -hex 32)"
docker compose -p trendradar-image -f docker/compose.image.yml up -d
```

看板、数据位置、保留和隐私限制同源码构建。更新时用 `latest` 或新版本标签，执行 `docker compose -p trendradar-image -f docker/compose.image.yml pull`，再执行上面的 `up -d`；停止时用同一文件和项目名执行 `down`。不要同时运行占用相同端口的两套部署。

## 本地 Node.js 22

需要 22.18 或更新的 22.x，这是构建工具 tsup 9 的要求。在源码根目录执行：

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm build
pnpm start
pnpm serve
```

`start` 执行抓取并生成报告；`serve` 启动本机看板 `http://127.0.0.1:3000`。持续调度可另开终端运行 `pnpm daemon`。数据、手动 30 天清理和备份限制同上；未设置口令时只在本机访问。更新源码后重新执行安装与构建，保留 `config/` 和 `output/`。

## GitHub Actions + Pages：公开静态报告

1. Fork 仓库并启用 Actions；在 Settings → Pages 将 Source 选为 **GitHub Actions**。
2. 在 Actions 中手动运行 **TrendRadar**，完成后打开 Pages 地址。可选：设置 Actions repository variable `TRENDRADAR_PAGES_ENABLED=true`，启用工作流中每天两次的计划任务。
3. 更新时将新版源码合入自己的 fork，再手动运行工作流。

Pages 公开报告 HTML、数据 JSON、CSS 和文本；只抓取和配置愿意公开的内容。它不提供本地看板、SQLite 服务或后台。默认抓取历史和报告存于 Actions cache：缓存可能被回收，不是备份，也不保证保留天数。

可选 WebDAV 历史备份：在 fork 的 **Settings → Secrets and variables → Actions → New repository secret** 分别添加 `TRENDRADAR_WEBDAV_URL`（包含目标目录的 URL）、`TRENDRADAR_WEBDAV_USERNAME` 和 `TRENDRADAR_WEBDAV_PASSWORD`。三个都设置后，工作流在抓取前恢复最新数据库（首次远端没有备份时继续），生成报告后上传快照；上传失败会使任务失败。否则使用上述缓存。备份不包含报告文件，WebDAV 服务器能读取数据库；请使用 HTTPS 和私有目录。坚果云需使用第三方应用密码，其 WebDAV 地址为 `https://dav.jianguoyun.com/dav/`（可在其下指定文件夹）；群晖 Synology 可启用 WebDAV Server 套件。我们未测试坚果云或 Synology，仅在 Apache mod_dav 上测试。工作流在本地用夹具复现，GitHub 实际运行与 Pages 发布仍需单独验收。
