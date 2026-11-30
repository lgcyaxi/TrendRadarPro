# 通知配置

TrendRadar Pro 支持多种通知渠道，可在报告生成后自动推送。

---

## 支持的通知渠道

| 渠道           | 状态 | 配置难度 |
| -------------- | ---- | -------- |
| 飞书机器人     | ✅   | ⭐       |
| 钉钉机器人     | ✅   | ⭐       |
| 企业微信机器人 | ✅   | ⭐       |
| Telegram Bot   | ✅   | ⭐⭐     |
| Bark (iOS)     | ✅   | ⭐       |
| Slack          | ✅   | ⭐⭐     |
| 通用 Webhook   | ✅   | ⭐⭐⭐   |

---

## 飞书机器人

### 步骤 1：添加机器人

1. 在飞书群聊中，点击右上角设置
2. 选择 **机器人** → **添加机器人**
3. 选择 **自定义机器人**
4. 设置机器人名称（如：TrendRadar）

### 步骤 2：获取 Webhook URL

1. 点击机器人进入设置
2. 复制 **Webhook 地址**

### 步骤 3：配置文件

**config/notification.yaml**：

```yaml
lark:
  enabled: true
  webhook_url: "https://open.feishu.cn/open-apis/bot/v2/hook/xxx"
```

**或使用环境变量**：

```bash
export TRENDRADAR_LARK_WEBHOOK_URL=https://open.feishu.cn/open-apis/bot/v2/hook/xxx
```

### 安全设置（推荐）

在飞书机器人设置中：

1. 启用 **签名验证**
2. 复制 **Secret**
3. 配置：

```yaml
lark:
  enabled: true
  webhook_url: "https://..."
  secret: "xxx"  # 或使用 TRENDRADAR_LARK_SECRET
```

---

## 钉钉机器人

### 步骤 1：添加机器人

1. 在钉钉群聊中，点击右上角设置
2. 选择 **智能群助手** → **添加机器人**
3. 选择 **自定义**（通过 Webhook 接入）

### 步骤 2：获取 Webhook URL

复制 **Webhook 地址**，格式：

```
https://oapi.dingtalk.com/robot/send?access_token=xxx
```

### 步骤 3：配置文件

```yaml
dingtalk:
  enabled: true
  webhook_url: "https://oapi.dingtalk.com/robot/send?access_token=xxx"
```

**或使用环境变量**：

```bash
export TRENDRADAR_DINGTALK_WEBHOOK_URL=https://oapi.dingtalk.com/robot/send?access_token=xxx
```

### 安全设置（推荐）

钉钉支持三种安全设置（选其一）：

**1. 自定义关键词**

- 添加关键词如 "TrendRadar"
- 消息必须包含该关键词

**2. 加签验证**

```yaml
dingtalk:
  enabled: true
  webhook_url: "https://..."
  secret: "xxx"  # 钉钉机器人 Secret
```

---

## 企业微信机器人

### 步骤 1：添加机器人

1. 在企业微信群聊中，点击右上角设置
2. 选择 **添加群机器人**
3. 新建机器人，设置名称

### 步骤 2：获取 Webhook URL

复制 **Webhook 地址**

### 步骤 3：配置

```yaml
wechat_work:
  enabled: true
  webhook_url: "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxx"
```

**或使用环境变量**：

```bash
export TRENDRADAR_WECHAT_WORK_WEBHOOK_URL=https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxx
```

---

## Telegram Bot

### 步骤 1：创建 Bot

1. 在 Telegram 搜索 **@BotFather**
2. 发送 `/newbot` 命令
3. 按提示设置名称
4. 获取 **Token**

### 步骤 2：获取 Chat ID

1. 将机器人添加到群聊或私聊
2. 发送一条消息
3. 访问以下 URL 获取 Chat ID：
    ```
    https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates
    ```

### 步骤 3：配置

```yaml
telegram:
  enabled: true
  bot_token: "1234567890:ABCdefGHIjklMNOpqrsTUVwxyz"
  chat_id: "-1001234567890"  # 群聊 ID 为负数
```

**或使用环境变量**：

```bash
export TRENDRADAR_TELEGRAM_BOT_TOKEN=1234567890:ABCdefGHIjklMNOpqrsTUVwxyz
export TRENDRADAR_TELEGRAM_CHAT_ID=-1001234567890
```

---

## Bark (iOS)

### 步骤 1：安装 App

从 App Store 下载
[Bark](https://apps.apple.com/us/app/bark-customed-notifications/id1403753865)

### 步骤 2：获取 Device Key

打开 Bark，复制 **Device Key**

### 步骤 3：配置

```yaml
bark:
  enabled: true
  device_key: "xxx"
  server: "https://api.day.app"  # 默认服务器
```

**或使用环境变量**：

```bash
export TRENDRADAR_BARK_DEVICE_KEY=xxx
export TRENDRADAR_BARK_SERVER=https://api.day.app
```

### 自定义服务器

如果自建 Bark 服务器：

```bash
export TRENDRADAR_BARK_SERVER=https://your-domain.com
```

---

## Slack

### 步骤 1：创建 Webhook

1. 访问 https://api.slack.com/apps
2. 创建新 App 或选择现有 App
3. 添加 **Incoming Webhooks** 功能
4. 激活并添加新的 Webhook URL

### 步骤 2：配置

```yaml
slack:
  enabled: true
  webhook_url: "https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXX"
```

**或使用环境变量**：

```bash
export TRENDRADAR_SLACK_WEBHOOK_URL=https://hooks.slack.com/services/...
```

---

## 通用 Webhook

适用于任何支持 HTTP POST 的服务：

```yaml
webhook:
  enabled: true
  url: "https://your-api.com/webhook"
  method: "POST"
  headers:
    Content-Type: "application/json"
    Authorization: "Bearer xxx"
```

**或使用环境变量**：

```bash
export TRENDRADAR_WEBHOOK_URL=https://your-api.com/webhook
export TRENDRADAR_WEBHOOK_HEADERS='{"Authorization":"Bearer xxx"}'
```

---

## 通知内容格式

### 报告推送

```
📊 TrendRadar 每日报告

📅 日期：2025-02-25
⏰ 时间：09:00:00

📈 热榜条目：50
📡 RSS 条目：20
🔥 新增：15

🔗 查看详情：https://...
```

### AI 分析摘要

```
🤖 AI 趋势分析

今日热点关键词：
1. 人工智能 (12 次)
2. 大模型 (8 次)
3. DeepSeek (6 次)

趋势解读：
AI 领域持续火热，多模态模型成为焦点...
```

---

## 多渠道配置

可同时启用多个渠道：

```yaml
lark:
  enabled: true
  webhook_url: "https://..."

dingtalk:
  enabled: true
  webhook_url: "https://..."

telegram:
  enabled: false  # 暂时禁用
```

---

## 测试通知

```bash
# 测试飞书通知
pnpm notify --channel lark --message "测试消息"

# 测试所有渠道
pnpm notify --all

# 仅生成报告不推送
pnpm report --no-push
```

---

## 常见问题

### Q: 收不到通知？

A: 检查：

- Webhook URL 是否正确
- 机器人是否在群聊中
- 网络是否可达

### Q: 通知内容被截断？

A: 各平台有长度限制，建议精简内容

### Q: 如何禁用通知？

A: 设置 `enabled: false` 或删除对应配置

---

## 下一步

- 📖 [配置指南](config-guide.md) - 完整配置说明
- 🚀 [快速开始](quickstart.md) - 部署教程
- ❓ [FAQ](faq.md) - 常见问题
