# 对话一键导出 — 把对话变成可交付的 Markdown / 纯文本 / Word 文档

零配置 · 零密钥 · 离线可用 · 零依赖

- 粘贴对话，一键导出带标题和时间戳的 `.md`、`.txt` 或真正的 `.docx`
- 代码块、表格、列表层级原样保留
- 支持只导出选中的消息（`1,3-5`）

DSH ≥ 0.2.0 · 任意模型 · 离线可用 · MIT

## 安装

```bash
dsh plugin --profile web add dsh-quick-copy
```

然后直接对模型说“把这段对话导出成 Word”，或输入：

```text
/copy-export docx 1-4
用户：帮我把这段整理成周报
助手：好的，本周完成：
- 插件发布
- 修复 2 个 bug
```

文件保存在 `<工作区>/.dsh/quick-copy/exports/`。

## 工具与命令

| 工具 | 作用 |
| --- | --- |
| `quick_copy_export` | 导出为 `md`（默认）/ `txt` / `docx`，可选 `title`、`selector` |
| `quick_copy_preview` | 只预览统计和 Markdown，不写文件 |
| `/copy-export [md\|txt\|docx] [selector]` | 命令行入口，正文跟在第一行之后 |

## 说明

- `dsh` >= 0.2.2-rc.5 < 0.3.0，Node >= 20，MIT；零依赖、不联网，文件只写进你的工作区
- 对话按说话人行切分（`User:` / `Assistant:`，也支持 `用户：` / `助手：`），没有说话人标记时整段视为一条用户消息

---

如果它帮你省掉了来回复制粘贴，欢迎在 [github.com/liuhange789/dsh-quick-copy](https://github.com/liuhange789/dsh-quick-copy) 点一个 ⭐。

[English](./README.md)