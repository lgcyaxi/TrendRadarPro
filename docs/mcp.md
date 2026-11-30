# MCP：用自然语言查询历史与管理配置

TrendRadarPro 提供本地 stdio MCP 服务。客户端在本机启动进程，不需要开放 HTTP 端口。需要 Node.js 22；先在项目目录运行 `corepack enable && pnpm install --frozen-lockfile && pnpm build`。配置目录和数据目录必须指向自己的本地文件；首次运行前请先采集数据。

下面的路径都是示例，请替换成自己的绝对路径。`args` 的第二项是配置目录；数据目录由配置的 `storage.local.data_dir` 或 `TRENDRADAR_DATA_DIR` 决定。

## Claude Desktop

在 Claude Desktop 的 MCP 配置文件中加入：

```json
{
  "mcpServers": {
    "trendradar": {
      "command": "/path/to/node",
      "args": ["/path/to/TrendRadarPro/packages/mcp-server/dist/index.js", "/path/to/TrendRadarPro/config"]
    }
  }
}
```

保存后重启客户端，并确认工具列表出现 TrendRadarPro。

## Cherry Studio

在 Cherry Studio 的 MCP 服务器设置中创建 stdio 服务，命令填写 Node 22 的绝对路径，参数依次填写 MCP 入口和配置目录。也可按客户端支持的 JSON 导入格式使用：

```json
{
  "mcpServers": {
    "trendradar": {
      "command": "/path/to/node",
      "args": ["/path/to/TrendRadarPro/packages/mcp-server/dist/index.js", "/path/to/TrendRadarPro/config"]
    }
  }
}
```

## 工具

| 工具 | 用途 |
| --- | --- |
| `get_latest_news` | 最近一天的热榜新闻 |
| `get_news_by_date` | 指定日期的热榜新闻 |
| `search_news` | 按标题、日期范围和平台 ID 搜索，支持分页和总数 |
| `get_news_daily_counts` | 按日统计匹配热榜新闻；没有匹配的日期不返回 |
| `get_trending_topics` | 指定日期的关键词频次 |
| `get_platform_stats` | 指定日期各平台的数量和平均排名 |
| `get_storage_info` | 存储统计 |
| `get_system_status` | 运行状态摘要 |
| `get_config` | 读取一个运行中配置节，敏感字段脱敏，不返回插件配置 |
| `validate_config_change` | 验证配置节补丁并预览，不写入 |
| `apply_config_change` | 显式启用写入后修改配置节 |
| `get_keywords` | 读取关键词文件 |
| `apply_keywords` | 显式启用写入后替换关键词文件 |

日期格式为 `YYYY-MM-DD`，范围两端均包含，使用采集记录的配置时区日期。`search_news` 默认返回 30 条，每页最多 500 条；使用 `offset` 获取后续页。平台筛选使用平台 ID，不是显示名称。搜索和统计仅覆盖热榜新闻，不包含 RSS；数据有变化时分页结果也可能变化。

例如：

- “从 2026-11-01 到 2026-11-14，哪些平台出现过英伟达？分批列出结果。”
- “统计这个日期范围内每天标题包含英伟达的热榜条数。”
- “只看某个平台 ID 在这个范围内的匹配结果。”

## 可选：允许配置写入

默认不能写入。只有信任客户端、模型和其会话中的指令时，才在该 MCP 服务器的客户端配置中加入：

```json
"env": { "TRENDRADAR_MCP_CONFIG_WRITE": "1" }
```

重启 MCP 进程后生效。启用后，客户端可以调用工具修改本地配置和关键词；恶意网页或对话内容可能诱使模型做出不希望的修改。先要求模型调用 `validate_config_change` 并审阅预览，再明确要求应用；不再需要时删除该环境变量并重启。

配置和关键词通过同目录原子替换写入，**需要重启 TrendRadarPro 才会生效**。配置读取展示的是进程启动时的运行配置；验证预览使用当前磁盘配置。密钥、令牌和 webhook 等敏感字段不能通过配置工具设置，请在本机通过环境变量或 `.env` 管理，勿把真实密钥粘贴给模型。插件配置不会通过配置工具返回。
