import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { deflateRawSync } from 'node:zlib'

const ROLE_RE = /^\s*(?:#{1,3}\s*)?(user|assistant|system|you|ai|me|用户|助手|我)\s*[:：]\s*(.*)$/i

const ROLE_LABEL = {
  user: 'User', you: 'User', me: 'User', '用户': 'User', '我': 'User',
  assistant: 'Assistant', ai: 'Assistant', '助手': 'Assistant',
  system: 'System',
}

/** Split a pasted conversation into messages by `User:` / `Assistant:` speaker lines. */
export function parseConversation(text) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n')
  const messages = []
  let current = null
  for (const line of lines) {
    const m = ROLE_RE.exec(line)
    if (m) {
      if (current) messages.push(current)
      const key = m[1].toLowerCase()
      current = { role: ROLE_LABEL[key] ?? 'User', content: m[2] ? [m[2]] : [] }
    } else if (current) {
      current.content.push(line)
    } else if (line.trim()) {
      current = { role: 'User', content: [line] }
    }
  }
  if (current) messages.push(current)
  return messages.map((msg, i) => ({
    index: i + 1,
    role: msg.role,
    content: msg.content.join('\n').replace(/^\n+|\n+$/g, ''),
  }))
}

/** Select messages: "all", "1,3-5", "2-" or empty (=> all). 1-based, out-of-range ignored. */
export function selectMessages(messages, selector = 'all') {
  const text = String(selector ?? '').trim().toLowerCase()
  if (!text || text === 'all' || text === '*') return [...messages]
  const wanted = new Set()
  for (const part of text.split(/[,\s]+/).filter(Boolean)) {
    const range = /^(\d+)?\s*-\s*(\d+)?$/.exec(part)
    if (range) {
      const from = range[1] ? Number(range[1]) : 1
      const to = range[2] ? Number(range[2]) : messages.length
      for (let i = Math.min(from, to); i <= Math.max(from, to); i += 1) wanted.add(i)
    } else if (/^\d+$/.test(part)) {
      wanted.add(Number(part))
    }
  }
  return messages.filter((msg) => wanted.has(msg.index))
}

/** Count structure kept in the export: code blocks, tables, lists, links. */
export function structureStats(messages) {
  const all = messages.map((msg) => msg.content).join('\n')
  const codeBlocks = (all.match(/^```/gm) ?? []).length
  const tables = (all.match(/^\|.*\|$/gm) ?? []).length
  const listItems = (all.match(/^\s*(?:[-*+]|\d+\.)\s+/gm) ?? []).length
  return { messages: messages.length, chars: all.length, codeBlocks: Math.floor(codeBlocks / 2), tableRows: tables, listItems }
}

export function renderMarkdown(messages, options = {}) {
  const title = options.title || 'Conversation Export'
  const timestamp = options.timestamp ?? new Date().toISOString()
  const out = [`# ${title}`, '', `> Exported ${timestamp} · ${messages.length} message(s)`, '']
  for (const msg of messages) {
    out.push(`## ${msg.index} · ${msg.role}`, '', msg.content, '')
  }
  return out.join('\n').trimEnd() + '\n'
}

export function renderText(messages, options = {}) {
  const title = options.title || 'Conversation Export'
  const timestamp = options.timestamp ?? new Date().toISOString()
  const out = [`${title}`, `Exported ${timestamp} · ${messages.length} message(s)`, '']
  for (const msg of messages) {
    out.push(`[${msg.index}] ${msg.role}:`, msg.content, '')
  }
  return out.join('\n').trimEnd() + '\n'
}

function xmlEscape(text) {
  return String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Turn messages into WordprocessingML paragraphs (headings bold, code lines monospace). */
export function buildDocumentXml(messages, options = {}) {
  const title = options.title || 'Conversation Export'
  const paras = []
  const para = (text, opts = {}) => {
    const run = `<w:rPr>${opts.bold ? '<w:b/>' : ''}${opts.mono ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="18"/>' : ''}</w:rPr><w:t xml:space="preserve">${xmlEscape(text)}</w:t>`
    paras.push(`<w:p><w:r>${run}</w:r></w:p>`)
  }
  para(title, { bold: true })
  para(`Exported ${options.timestamp ?? new Date().toISOString()} · ${messages.length} message(s)`)
  for (const msg of messages) {
    para(`${msg.index}. ${msg.role}`, { bold: true })
    let inCode = false
    for (const line of String(msg.content).split('\n')) {
      if (/^```/.test(line)) {
        inCode = !inCode
        continue
      }
      para(line, { mono: inCode })
    }
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W_NS}"><w:body>${paras.join('')}<w:sectPr/></w:body></w:document>`
}

const W_NS = 'http' + '://schemas.openxmlformats.org/wordprocessingml/2006/main'
const CT_NS = 'http' + '://schemas.openxmlformats.org/package/2006/content-types'
const REL_NS = 'http' + '://schemas.openxmlformats.org/package/2006/relationships'
const OD_REL = 'http' + '://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument'
export const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="' + CT_NS + '"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
export const ROOT_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + REL_NS + '"><Relationship Id="rId1" Type="' + OD_REL + '" Target="word/document.xml"/></Relationships>'

export function crc32(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i]
    for (let k = 0; k < 8; k += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Minimal stored-ZIP writer: enough for an unpacked .docx. */
export function writeZip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8')
    const comp = deflateRawSync(data)
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(comp.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    locals.push(local, name, comp)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(comp.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, name)
    offset += 30 + name.length + comp.length
  }
  const centralBuf = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralBuf.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBuf, end])
}

/** Build a real .docx (unzipped Office Open XML) from messages. */
export function buildDocx(messages, options = {}) {
  const doc = buildDocumentXml(messages, options)
  return writeZip([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: ROOT_RELS },
    { name: 'word/document.xml', data: doc },
  ])
}

function slugify(text) {
  return (
    String(text ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'conversation'
  )
}

/** Write the export under <workspace>/.dsh/quick-copy/exports/ and return its path. */
export async function writeExport(workspace, messages, options = {}) {
  const format = (options.format ?? 'md').toLowerCase()
  const dir = path.join(workspace, '.dsh', 'quick-copy', 'exports')
  await mkdir(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-')
  const title = options.title || 'Conversation Export'
  const base = `${slugify(options.slug || title)}-${stamp}`
  let file
  let bytes
  if (format === 'docx') {
    file = path.join(dir, `${base}.docx`)
    bytes = buildDocx(messages, { title })
  } else if (format === 'txt' || format === 'text') {
    file = path.join(dir, `${base}.txt`)
    bytes = Buffer.from(renderText(messages, { title }), 'utf8')
  } else {
    file = path.join(dir, `${base}.md`)
    bytes = Buffer.from(renderMarkdown(messages, { title }), 'utf8')
  }
  await writeFile(file, bytes)
  return { file, bytes: bytes.length, format, title }
}

export function formatExportReport(result, stats, preview) {
  const lines = [
    '## Quick Copy export',
    '',
    `- file: \`${result.file}\``,
    `- format: ${result.format} · ${result.bytes} bytes`,
    `- messages: ${stats.messages} · chars: ${stats.chars} · code blocks: ${stats.codeBlocks} · table rows: ${stats.tableRows} · list items: ${stats.listItems}`,
    '',
    'Preview:',
    '',
    preview,
  ]
  return lines.join('\n')
}