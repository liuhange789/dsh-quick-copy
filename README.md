# Quick Copy — export any conversation as Markdown, text or Word .docx

No config. No API key. Offline. Zero dependencies.

- Paste a conversation → get a clean `.md`, `.txt` or real `.docx` with title and timestamp
- Keeps code blocks, tables and list levels exactly as written
- Export the whole session or only the messages you pick (`1,3-5`)

DSH ≥ 0.2.0 · any model · works offline

## Install

```bash
dsh plugin --profile web add dsh-quick-copy
```

Then ask the model to "export this conversation as a Word document", or run:

```text
/copy-export docx 1-4
User: 帮我把这段整理成周报
Assistant: 好的，本周完成：
- 插件发布
- 修复 2 个 bug
```

Files land in `<workspace>/.dsh/quick-copy/exports/`.

## Tools

| Tool | What it does |
| --- | --- |
| `quick_copy_export` | write the export as `md` (default), `txt` or `docx`; optional `title`, `selector` |
| `quick_copy_preview` | show stats and the rendered Markdown without writing a file |

## Commands

| Command | What it does |
| --- | --- |
| `/copy-export [md\|txt\|docx] [selector]` | export the conversation text that follows the first line |

## Compatibility

- `dsh` >= 0.2.2-rc.5 < 0.3.0, Node >= 20, MIT
- Zero dependencies, no network; everything stays in your workspace

## Limits

The conversation is parsed from speaker lines (`User:` / `Assistant:`, also `用户：` / `助手：`). Messages without speaker lines become one user message.

---

If Quick Copy saved you a copy-paste marathon, a ⭐ on [github.com/liuhange789/dsh-quick-copy](https://github.com/liuhange789/dsh-quick-copy) helps others find it.

[中文说明](./README.zh.md)