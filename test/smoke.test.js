import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { apply, inject, name } from '../src/index.js'
import {
  buildDocx,
  parseConversation,
  renderMarkdown,
  selectMessages,
  structureStats,
  writeExport,
} from '../src/core/export.js'
import { readZip, zipText } from '../src/kit/zip.js'

function mockCtx() {
  const tools = new Map()
  const commands = new Map()
  return {
    tools,
    commands,
    ctx: {
      log() {},
      tools: { register: (d) => { tools.set(d.name, d); return () => tools.delete(d.name) } },
      commands: { register: (d) => { commands.set(d.name, d); return () => commands.delete(d.name) } },
    },
  }
}

const CONVO = `User: 帮我把这段整理成周报
Assistant: 好的，以下是本周进展：
- 完成插件发布
- 修复 2 个 bug

| 项目 | 状态 |
| --- | --- |
| 发布 | 完成 |

\`\`\`js
console.log('hi')
\`\`\`

User: 再补一句下周计划
Assistant: 下周计划：接入 Awesome 列表。`

test('plugin contract: 2 tools + 1 command, disposers release them', () => {
  const { ctx, tools, commands } = mockCtx()
  const dispose = apply(ctx)
  assert.equal(name, 'dsh-quick-copy')
  assert.deepEqual([...inject].sort(), ['commands', 'tools'])
  assert.deepEqual([...tools.keys()].sort(), ['quick_copy_export', 'quick_copy_preview'])
  assert.deepEqual([...commands.keys()], ['copy-export'])
  dispose()
  assert.equal(tools.size, 0)
  assert.equal(commands.size, 0)
})

test('parseConversation splits on speaker lines and keeps structure', () => {
  const msgs = parseConversation(CONVO)
  assert.equal(msgs.length, 4)
  assert.equal(msgs[0].role, 'User')
  assert.equal(msgs[1].role, 'Assistant')
  assert.ok(msgs[1].content.includes('```js'))
  const stats = structureStats(msgs)
  assert.equal(stats.codeBlocks, 1)
  assert.equal(stats.tableRows, 3)
  assert.equal(stats.listItems, 2)
})

test('selectMessages supports ranges and ignores out-of-range', () => {
  const msgs = parseConversation(CONVO)
  const picked = selectMessages(msgs, '2,4-9')
  assert.deepEqual(picked.map((m) => m.index), [2, 4])
  assert.equal(selectMessages(msgs, 'all').length, 4)
})

test('renderMarkdown stamps the title and keeps code fences', () => {
  const md = renderMarkdown(parseConversation(CONVO), { title: 'Weekly Report' })
  assert.match(md, /^# Weekly Report/)
  assert.match(md, /## 2 · Assistant/)
  assert.match(md, /```js/)
  assert.match(md, /\| 发布 \| 完成 \|/)
})

test('buildDocx produces a valid zip with word/document.xml', () => {
  const buf = buildDocx(parseConversation(CONVO), { title: '周报' })
  assert.equal(buf[0], 0x50)
  assert.equal(buf[1], 0x4b)
  const entries = readZip(buf)
  assert.ok(entries.has('[Content_Types].xml'))
  assert.ok(entries.has('word/document.xml'))
  const doc = zipText(entries, 'word/document.xml')
  assert.ok(doc.includes('周报'))
  assert.ok(doc.includes('Weekly') === false)
})

test('writeExport writes md/txt/docx under .dsh/quick-copy/exports', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'quick-copy-'))
  try {
    const msgs = parseConversation(CONVO)
    const md = await writeExport(dir, selectMessages(msgs, '1-2'), { format: 'md', title: 'Test Doc' })
    assert.match(md.file.replace(/\\/g, '/'), /\.dsh\/quick-copy\/exports\/test-doc-.*\.md$/)
    assert.ok((await readFile(md.file, 'utf8')).includes('# Test Doc'))
    const docx = await writeExport(dir, msgs, { format: 'docx', title: 'Doc X' })
    const buf = await readFile(docx.file)
    assert.equal(buf.subarray(0, 2).toString('latin1'), 'PK')
    const txt = await writeExport(dir, msgs, { format: 'txt', title: 'Plain' })
    assert.ok((await readFile(txt.file, 'utf8')).includes('[1] User:'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('/copy-export command writes a file', async () => {
  const { ctx, commands } = mockCtx()
  apply(ctx)
  const dir = await mkdtemp(path.join(os.tmpdir(), 'quick-copy-cmd-'))
  try {
    const res = await commands.get('copy-export').handler({
      rawInput: 'md 1-2\n' + CONVO,
      agent: { workspace: { path: dir } },
    })
    assert.equal(res.kind, 'success')
    assert.match(res.text, /Exported 2 messages/)
    const empty = await commands.get('copy-export').handler({ rawInput: '' })
    assert.match(empty.text, /Usage/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})