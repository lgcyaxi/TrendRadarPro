# AI 分析配置

打开本文件时，你想启用 AI 分析，或排查为什么设置了 Key 但报告没有 AI 内容。

## 当前结论

已验证可用：

- `config/ai.yaml` 加载与 Zod 校验
- `TRENDRADAR_AI_API_KEY`、`TRENDRADAR_AI_API_BASE`、`TRENDRADAR_AI_MODEL` 覆盖 YAML
- OpenAI 兼容 `POST {api_base}/chat/completions`
- Bearer Token 注入
- 响应内容、模型名和 token 用量解析
- 看板读取配置时隐藏 API Key
- 看板在允许写入时保存 AI 配置

尚未接入运行链路：

- `translation.enabled` 不会触发翻译。
- `analysis.prompt_file` 当前不会被内置 AI 分析读取；内置提示词在 `packages/core/src/ai/provider.ts` 中。

不要把这两项写进部署承诺。

## 启用条件

AI 分析必须同时满足：

1. `config/ai.yaml` 中 `analysis.enabled: true`
2. `api_key` 非空，或环境变量 `TRENDRADAR_AI_API_KEY` 非空
3. 运行 `start`、`report` 或守护进程的 `analyze` 动作
4. 要在 HTML 报告中显示，`config/report.yaml` 中 `regions.ai_analysis: true`

注意：即使 `regions.ai_analysis` 为 false，只要 `analysis.enabled` 和 Key 为真，报告流程仍可能调用 AI 并消耗 token；Markdown/文本/邮件导出会使用原始 `aiAnalysis` 字段，只是 HTML 不生成专门区域。确定不用 AI 时请保持 `analysis.enabled: false`。

## 配置示例

DeepSeek：

```yaml
# config/ai.yaml
model: deepseek-chat
api_base: https://api.deepseek.com/v1
temperature: 0.7
max_tokens: 4096
timeout_ms: 30000
analysis:
  enabled: true
  language: zh-CN
  mode: full
  max_news: 50
  schedule_cadence: once_daily
```

```yaml
# config/report.yaml
regions:
  ai_analysis: true
```

密钥：

```bash
export TRENDRADAR_AI_API_KEY=sk-your-key
```

OpenAI 将 `api_base` 改为 `https://api.openai.com/v1`，`model` 改为你的模型名。

## 支持范围

内置实现直接请求：

```text
{api_base}/chat/completions
```

因此只支持能按 OpenAI Chat Completions 语义暴露该路径的服务，例如 DeepSeek、OpenAI、兼容网关或本地兼容服务。Azure OpenAI 的原生部署 URL 不是这个形态；必须通过兼容网关转换后再使用。

## Provider profiles

设置环境变量即可切换内置 profile，无需手写 Base URL 和默认模型：

| `TRENDRADAR_AI_PROVIDER` | 默认 Base URL | 默认模型 |
| --- | --- | --- |
| `deepseek` | `https://api.deepseek.com/v1` | `deepseek-chat` |
| `kimi` | `https://api.moonshot.cn/v1` | `kimi-k2` |
| `glm` | `https://api.z.ai/api/paas/v4` | `glm-4.6` |
| `minimax` | `https://api.minimax.io/v1` | `MiniMax-M2.5` |
| `custom` | 使用 `config/ai.yaml` | 使用 `config/ai.yaml` |

```env
TRENDRADAR_AI_PROVIDER=kimi
TRENDRADAR_AI_API_KEY=your-key
```

如需本地服务或非默认模型，再显式覆盖：

```env
TRENDRADAR_AI_PROVIDER=custom
TRENDRADAR_AI_API_BASE=http://localhost:8000/v1
TRENDRADAR_AI_MODEL=deepseek-v4-flash
```

## 参数

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `model` | `deepseek-chat` | 请求体中的模型名 |
| `api_key` | 空 | 建议用环境变量 |
| `api_base` | DeepSeek v1 | 不带末尾 `/chat/completions` |
| `timeout_ms` | 30000 | 请求超时 |
| `temperature` | 0.7 | 采样温度，0–2 |
| `max_tokens` | 4096 | 最大输出 token |
| `analysis.enabled` | false | 是否调用 AI |
| `analysis.language` | `zh-CN` | 要求模型响应的语言 |
| `analysis.mode` | `full` | 配置已传入接口；当前内置提示词不区分实现 |
| `analysis.max_news` | 50 | 最多送入的新闻条数 |
| `analysis.schedule_cadence` | `once_daily` | `insight` 在同一目标日已有 snapshot 时跳过；`every_cycle` 表示时间窗内每个 daemon cycle 都重新生成 |
| `report.article_fetching.enabled` | false | 抓取少量Top排名正文供后续分析使用 |

## 看板设置

看板的 Configuration → ai 面板可以查看和编辑配置。读取时 Key 显示为 `***`；留空保存表示保留磁盘上的旧 Key，勾选清除才清空。

写配置需要启动服务时设置：

```bash
TRENDRADAR_ALLOW_CONFIG_WRITE=true
```

保存成功只代表写入 YAML；正在运行的进程不会热加载，需要重启守护进程或 dashboard。

## Overview 摘要

Overview 页会显示最近一次持久化的 AI snapshot。可以在 timeline 中把 `insight` 动作放到指定时间窗，让守护进程自动生成：

```yaml
- { start: "08:30", end: "08:59", actions: ["insight"] }
```

AI 未启用或 API key 缺失时，该动作会跳过，不影响抓取。Review 控制台只能阅读已生成的摘要，不能手动消耗 AI 配额；手动生成只在 Admin 控制台提供。
默认 `analysis.schedule_cadence: once_daily` 会在当天已有日度 snapshot 后跳过后续调度，适合固定时间点生成一次。改为 `every_cycle` 则时间窗内每个 daemon cycle 都会按最新数据重新生成。Admin 的手动生成不受这个节奏限制。

## 排查

| 现象 | 检查 |
| --- | --- |
| 完全没有日志 | `analysis.enabled` 是否为 true |
| 请求 401 | Key 错误，或被空环境变量/旧 YAML 覆盖 |
| 请求 404 | `api_base` 写到了错误层级；不要包含 `/chat/completions` |
| HTML 没有 AI 区域 | `regions.ai_analysis` 是否开启，报告是否生成成功 |
| 超时 | 网络连通性、模型响应时间、`timeout_ms` |
| 余额/限流 | 查看日志中的 `AI API error` 状态码和响应 |
