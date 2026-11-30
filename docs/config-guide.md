# 配置指南

打开本文件时，你需要修改 `config/` 下的某个 YAML，或确认环境变量覆盖关系。也可以参考[聊天模型配置指南](llm-config.md)生成配置，再在项目根目录运行 `node packages/cli/dist/index.js config validate`（其他配置目录使用 `--config <目录>`）。该命令只离线检查格式，不检查 URL 可达性、提供商源 ID 或通知投递。

## 配置优先级

```text
非空 TRENDRADAR_* 环境变量 > 独立 config/<节>.yaml > config/config.yaml 的对应节 > Zod 默认值
```

`.env` 位于项目根目录，由配置加载器读入。敏感值优先用环境变量或运行平台 Secret 注入，不要提交到 Git。

## 文件分工

| 文件 | 控制内容 |
| --- | --- |
| `app.yaml` | 时区、日志级别 |
| `platforms.yaml` | NewsNow/OmniTrends Provider、热榜源、RSS 源 |
| `keywords.txt` | 关键词和全局过滤词 |
| `report.yaml` | 报告模式、区域、排序、权重 |
| `report.yaml → article_fetching` | 可选的Top排名正文抓取 |
| `storage.yaml` | 本地数据目录、保留天数 |
| `timeline.yaml` | 守护进程时间窗与动作 |
| `notification.yaml` | 通知总开关和渠道 |
| `ai.yaml` | AI 端点、模型、分析参数 |
| `plugins.yaml` | 动态插件加载 |

## 关键词

`keywords.txt` 使用 `[GLOBAL_FILTER]` 和 `[WORD_GROUPS]` 两个区域，空行分隔词组，`#` 开头的行是注释。全局过滤支持普通词和正则；词组内普通词任一命中即可，所有 `+词` 必须命中，`!词` 命中时排除该组，`@正整数` 限制显示条数。词和正则均可用于 `+`、`!`。

```text
[GLOBAL_FILTER]
广告

[WORD_GROUPS]
[天文]
/彗星|流星/ => 天象
观星 => 星空
+夜空
!招聘
@5
```

组第一行的 `[别名]` 只作为整组显示名；没有组别名时，按普通词、必需词的顺序，用各行别名或词本身以 ` / ` 连接。`关键词 => 别名` 和 `/正则/flags => 别名` 中的别名只影响显示。正则与上游一样始终忽略大小写，尾随的小写 flags 接受但不改变匹配方式。旧格式 `名称 [别名]` 仍可使用，且名称本身也参与匹配；没有别名时，第一行普通词同样参与匹配。

## 数据源

`providers` 定义上游 API。当前支持 `newsnow` 与 `omnitrends` 两类 Provider。热榜源通过 `provider` 字段路由，未指定时使用 `default: true` 的 Provider。

新增 RSS 源：

```yaml
rss:
  feeds:
    - id: my-feed
      name: 我的订阅
      url: https://example.com/feed.xml
      enabled: true
```

自建 OmniTrends 时，先在 `providers` 中启用并填写 `base_url`，再把需要的源路由到该 Provider。

## 报告

`region_order` 控制顺序，`regions` 控制是否输出。当前区域：

- `new_items`：新增
- `hotlist`：关键词命中的热榜
- `rss`：关键词命中的 RSS
- `standalone`：全量平台/订阅输出
- `ai_analysis`：AI 分析

AI 要出现在 HTML 报告中，需要同时开启 `ai.yaml` 的 `analysis.enabled` 与 `report.yaml` 的 `regions.ai_analysis`。

### 正文抓取

`article_fetching` 默认关闭。开启后每轮只抓取排名不超过 `rank_limit` 的最多 `max_articles` 条，受超时、响应大小、SSRF 防护和请求间隔限制；正文独立存入 `article_bodies`，不改变热榜条目身份。

## 存储与保留

目前仅本地 SQLite，S3/R2 不支持。OmniTrends 已支持：在 providers 中配置 `type: omnitrends` 和实际 base_url，再在对应 source 填 provider ID。它使用 `/api/s?id=源ID&latest`，返回 items 数组；不要假设不同实例拥有相同源 ID。

抓取后飙升提醒：在 notification.yaml 开启总开关及 `breakout.enabled`，设置 `min_gain`（至少上升几名）、`max_rank`（最新进入前几名）、`max_items`（最多几条）。成功发送按渠道持久化去重。通知渠道仍需配置；默认不会发送。

默认数据目录是 `./output/news`。Docker/NAS 部署不要把数据库放进镜像层；挂载 `./output:/app/output`，让宿主机保存 SQLite 和报告。

## 调度

`timeline.yaml` 的时间使用 `app.yaml` 的时区。每个时间窗可运行：

- `collect`：抓取并入库
- `analyze`：生成报告；同窗包含 `push` 时会自动推送
- `push`：仅推送
- `insight`：生成并保存 Overview AI 摘要；AI 未启用时自动跳过；默认同一目标日只生成一次，`ai.yaml` 的 `analysis.schedule_cadence: every_cycle` 可改为每轮重新生成

示例：每天 08:30 生成 Overview 摘要：

```yaml
presets:
  default:
    periods:
      - { start: "08:30", end: "08:59", actions: ["insight"] }
```

## 环境变量速查

| 变量 | 作用 |
| --- | --- |
| `TRENDRADAR_TIMEZONE` | 覆盖时区 |
| `TRENDRADAR_LOG_LEVEL` | 覆盖日志级别 |
| `TRENDRADAR_DATA_DIR` | 覆盖本地数据目录 |
| `TRENDRADAR_WEBDAV_URL` | WebDAV 备份目录 URL，建议 HTTPS |
| `TRENDRADAR_WEBDAV_USERNAME` | WebDAV 用户名 |
| `TRENDRADAR_WEBDAV_PASSWORD` | WebDAV 密码或应用密码，勿提交 |
| `TRENDRADAR_WEBDAV_RETENTION` | 保留的日期快照数，正整数，默认 7；另保留 latest |
| `TRENDRADAR_RETENTION_DAYS` | 覆盖保留天数 |
| `TRENDRADAR_PROVIDER_NEWSNOW_BASE_URL` | 覆盖 NewsNow Provider |
| `TRENDRADAR_PROVIDER_OMNITRENDS_BASE_URL` | 覆盖 OmniTrends Provider |
| `TRENDRADAR_AI_API_KEY` | AI API Key |
| `TRENDRADAR_AI_PROVIDER` | AI provider profile |
| `TRENDRADAR_AI_API_BASE` | OpenAI 兼容 API Base URL |
| `TRENDRADAR_AI_MODEL` | AI 模型名 |
| `TRENDRADAR_WEB_HOST` | 看板绑定地址 |
| `TRENDRADAR_CONSOLE_MODE` | 控制台形态：`review` 或 `admin` |
| `TRENDRADAR_API_TOKEN` | 看板/API Bearer Token |
| `TRENDRADAR_ALLOW_CONFIG_WRITE` | 是否允许看板写配置 |
| `TRENDRADAR_ALLOW_DB_WRITE` | 是否允许看板数据库维护 |

`TRENDRADAR_CONSOLE_MODE` 默认 `review`。公开部署保持 review，并让两个写权限保持 `false`；Admin 是另一个仅在可信内网部署的可选服务。

通知环境变量见[通知配置](notification.md)。
