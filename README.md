# dsh-cron-explain

一个给 DeepSeek Harness（DSH）用的 cron 工具插件：**校验 cron 表达式、用自然语言解释它、计算接下来几次运行时间**。

零依赖、只读、不联网。安装后模型会多出一个 `cron_explain` 工具：你问「`0 9 * * MON-FRI` 是什么意思，下次什么时候跑？」，它就能直接回答。

## 安装

从 npm 安装到某个 profile：

```sh
dsh plugin --profile desktop add dsh-cron-explain
```

从本地目录安装（开发时）：

```sh
dsh plugin --profile demo add ./dsh-cron-explain
```

也可以把仓库地址或 tarball 交给 `dsh plugin add`。安装后重启该 profile，在 Plugins 页面确认 `Cron explain` 已启用。

## 使用

直接对模型说：

> 解释 `*/15 9-17 * * MON-FRI`，并告诉我北京时间接下来 3 次运行时间。

模型会调用 `cron_explain`。参数：

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `expression` | string（必填） | — | 5 字段 cron：分 时 日 月 周 |
| `count` | integer 1–20 | 5 | 返回几次运行时间 |
| `from` | ISO 8601 string | 当前时间 | 从什么时候开始找 |
| `timezone` | string | `local` | `local`、`UTC`，或 `+08:00` 这样的固定偏移 |

返回示例：

```json
{
  "expression": "0 9 * * MON-FRI",
  "timezone": "Asia/Shanghai",
  "description": "At minute 0 of hour 9 on Monday, Tuesday, Wednesday, Thursday, Friday.",
  "next": [
    { "iso": "2026-11-30T01:00:00.000Z", "inZone": "2026-11-30 09:00 (CST)" }
  ]
}
```

## 支持的语法

- `*`、`?`、列表 `1,15`、范围 `9-17`、步长 `*/15`、`1-59/5`
- 月份名 `JAN`–`DEC`，星期名 `SUN`–`SAT`；星期 `7` 等同 `0`（周日）
- 标准 cron 的「日 / 周」规则：两者都受限时，满足任意一个即触发（Vixie 语义）
- 时区：`local`（DSH 所在机器时区）、`UTC`、固定偏移 `±HH:MM`

**不支持**：秒级字段（6 字段）、`@daily` 等别名、`L`/`W`/`#` 扩展、IANA 时区名（如 `Asia/Shanghai` 不能直接填，请用 `+08:00` 或 `local`）。这些会明确报错，而不是猜一个结果。

## 开发

```sh
node --test          # 10 个单元测试，无需安装依赖
```

目录：

```text
cron.js            纯解析/匹配/描述逻辑（无 DSH 依赖）
index.js           Cordis 插件入口，注册 cron_explain 工具
cordis.patch.yml   bundle 安装时插入的配置行
locale/            插件市场展示用的标题与描述
test/              单元测试
```

## 发布

```sh
npm publish                       # 需要先 npm login
```

发布后到 <https://www.dsh.so/submit/> 填 `dsh-cron-explain`：dsh.so 会拉取 npm tarball、做格式检查和安全扫描，通过后提交审核。npm-only 条目不需要 GitHub 仓库；有仓库时额外加 `dsh-plugin` topic 可被自动索引。

## License

MIT
