# 用聊天模型生成配置

无需购买模型服务：可以使用任意免费聊天模型帮助生成配置；这里的聊天模型与 TrendRadarPro 自身可选的 AI 分析是两回事。**不要向聊天模型发送密钥、令牌、Webhook、密码、私人订阅地址或其他敏感信息**。敏感值只在本机 `.env` 或环境变量中提供；不要提交 `.env`。

## 配置文件

`config/app.yaml` 管时区和日志；`platforms.yaml` 管热榜、RSS 和上游；`keywords.txt` 管关键词及排除词；`report.yaml` 管报告；`timeline.yaml` 管调度时间窗；`notification.yaml` 管通知开关；`ai.yaml` 管应用内 AI；`storage.yaml` 管本地存储；`plugins.yaml` 管插件。`config/config.yaml` 可合并各节，但同名独立分节文件优先；非空环境变量再覆盖文件。

## 使用步骤

1. 描述关注主题、热榜或 RSS、时区、报告和通知需求；RSS 地址如有隐私不要发给模型。
2. 把下方提示词和完整的「格式参考」一起复制给免费聊天模型，填入需求。必要时先回答模型的澄清问题。
3. 以仓库现有 `config/` 示例文件为起点，审阅结果并按标注路径保存完整文件；未返回的文件不改。不要覆盖已有配置而不先核对。
4. 在项目根目录运行 `node packages/cli/dist/index.js config validate`；其他目录用 `--config <目录>`。如尚未构建，请先按部署指南安装依赖并构建。Docker Compose 部署则在项目根目录运行 `docker compose run --rm --no-deps trendradar config validate --config /app/config`（先按部署指南准备 Compose 配置并构建镜像）。修正错误后重复检查。
5. 校验通过后再运行，例如 `node packages/cli/dist/index.js crawl`。校验不联网、不抓取、不写入数据；不能证明地址可访问、源 ID 在上游有效或通知能送达。

修改现有配置时，将要修改的**当前文件完整内容**粘贴给模型，先把所有密钥、令牌、Webhook、私人地址和身份信息替换为占位符；如果敏感地址本身无法公开，不要发给模型。模型只返回修改后的完整文件，未提到的设置应保留。保存前自行审阅；实际敏感值仍只留在本机环境变量中。

## 可复制提示词

```text
你是 TrendRadarPro 配置助手。仅使用我提供的本版本格式参考和需求，不要使用其他 TrendRadar 项目的格式，不要编造字段、来源 ID、URL 或密钥。不足以确定时先问我。不要请求或输出真实密钥、令牌、Webhook、密码或私人地址。

需求：[填写关注主题、数据源、时区、报告、通知和应用内 AI 需求]

请仅输出需要更改的完整文件，每个代码块前标注准确的 config/ 路径；已有文件仅按我的要求修改，其余内容保留。分节 YAML 不要包一层与文件同名的键。关键词遵照参考中的分组语法。通知敏感值留空，由我在本机用环境变量设置。列出需本机设置的环境变量、未确定事项和离线验证命令；不要声称验证通过或通知一定送达。采集频率如有要求，说明使用 daemon 的 --interval 参数，不要编造 YAML 字段。

[如为修改：粘贴已脱敏的当前文件]
[粘贴下面的完整格式参考]
```

## 格式参考（与提示词一起复制）

```text
所有文件放在 config/，YAML 键用 snake_case。独立文件内容是对应节的内部映射，不要额外包 app:、platforms: 等。未填写的字段使用程序默认值；现有配置修改时保留其他内容。

app.yaml：timezone: Asia/Shanghai；log_level: debug | info | warn | error。
platforms.yaml：
  providers 是数组，每项 id、type（newsnow 或 omnitrends）、base_url（URL），可选 enabled、default（布尔值）。不要编造提供商地址。
  hotlist: { enabled: true, request_interval_ms: 2000, timeout_ms: 10000, max_retries: 2, sources: [...] }。sources 每项 id、name 必填，可选 enabled 和 provider。
  rss: { enabled: true, freshness_filter: true, request_interval_ms: 1000, feeds: [...] }。feeds 每项 id、name、url 必填，可选 enabled、max_age_days（正整数）。只用用户提供或参考中列出的 RSS URL。
  内置示例热榜 ID（仅限示例中的 NewsNow 源）：toutiao（今日头条）、weibo（微博热搜）、zhihu（知乎热榜）、baidu（百度热搜）、bilibili-hot-search（哔哩哔哩）、douyin（抖音热点）、wallstreetcn-hot（华尔街见闻）、thepaper（澎湃新闻）、cls-hot（财联社）、ifeng（凤凰网）、tieba（百度贴吧）。示例 RSS：id hackernews，name Hacker News，url https://hnrss.org/frontpage。ID 能否在提供商使用仍须实际验证。
report.yaml：mode: daily | current | incremental；display_mode: keyword | platform；rank_threshold、max_news_per_keyword 为正整数；regions 中可用 new_items、hotlist、rss、standalone、ai_analysis 布尔值。
storage.yaml：backend: local；local 下 data_dir 是路径，retention_days 是正整数。
timeline.yaml：presets 下以预设名为键，每项有 description 和 periods 数组；每个 period 包含 start、end（"HH:MM"）和 actions 数组，动作仅 collect、analyze、push、insight。时间使用 app 时区。轮询间隔由 daemon --interval <分钟> 控制。
notification.yaml：enabled 是总开关；channels 下渠道各有 enabled。Telegram 示例：
  enabled: true
  channels:
    telegram:
      enabled: true
      bot_token: ""
      chat_id: ""
  本机使用 TRENDRADAR_TELEGRAM_BOT_TOKEN 和 TRENDRADAR_TELEGRAM_CHAT_ID 注入。不要在文件中写密钥。其他受环境变量支持的敏感项见配置指南；不支持环境注入的敏感渠道不要推荐使用。
ai.yaml：provider 可为 deepseek、kimi、glm、minimax、custom；analysis 下 enabled 为布尔值，language 为语言，mode 为 full 或 summary。密钥用 TRENDRADAR_AI_API_KEY，不写进文件。
keywords.txt：
  [GLOBAL_FILTER] 后每行一个全局排除词或 /正则/；[WORD_GROUPS] 后每行一个关键词，空行分组，第一行也参与匹配。组首 [组别名] 指定整组显示名；关键词 => 别名、/正则/flags => 别名指定单行显示名。正则始终忽略大小写，尾随小写 flags 不改变匹配方式。+词 必含，!词 排除，@正整数 限制数量；# 开头为注释。
```

例如 `keywords.txt`：

```text
[GLOBAL_FILTER]
广告

[WORD_GROUPS]
[人工智能]
人工智能
大模型
!招聘

/芯片|半导体/ => 芯片
```

更多字段和环境变量参见[配置指南](config-guide.md)及仓库中的示例文件。校验通过只代表离线格式检查通过，不代表抓取、报告或通知已实测。
