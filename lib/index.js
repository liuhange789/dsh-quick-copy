import { createLogger, registerCommand, registerTool, workspacePath } from './kit/host.js'
import {
  formatExportReport,
  parseConversation,
  renderMarkdown,
  renderText,
  selectMessages,
  structureStats,
  writeExport,
} from './core/export.js'

export const name = 'dsh-quick-copy'
export const inject = ['commands', 'tools']

const FORMATS = ['md', 'txt', 'docx']

export function apply(ctx) {
  const log = createLogger(ctx, name)
  const disposers = []

  disposers.push(
    registerTool(ctx, {
      name: 'quick_copy_export',
      description:
        'Export a pasted conversation as a structured document (Markdown, plain text or Word .docx) under <workspace>/.dsh/quick-copy/exports/. Keeps code blocks, tables and list levels, stamps title and time, and can export only selected messages (selector "1,3-5").',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['conversation'],
        properties: {
          conversation: { type: 'string', description: 'Conversation text with speaker lines like "User:" and "Assistant:"' },
          format: { type: 'string', enum: FORMATS, description: 'Output format: md (default), txt or docx' },
          title: { type: 'string', description: 'Document title' },
          selector: { type: 'string', description: 'Messages to include: "all" (default) or 1-based ranges like "1,3-5"' },
        },
      },
      async execute(args, exec) {
        const messages = parseConversation(args.conversation)
        if (!messages.length) throw new Error('No messages found. Use speaker lines like "User:" and "Assistant:".')
        const picked = selectMessages(messages, args.selector ?? 'all')
        if (!picked.length) throw new Error(`selector "${args.selector}" matched no messages (1-${messages.length})`)
        const format = FORMATS.includes(String(args.format ?? '').toLowerCase()) ? String(args.format).toLowerCase() : 'md'
        const workspace = workspacePath(exec)
        const result = await writeExport(workspace, picked, { format, title: args.title })
        const stats = structureStats(picked)
        const preview = format === 'txt' ? renderText(picked, { title: args.title }) : renderMarkdown(picked, { title: args.title })
        log.info(`quick_copy_export -> ${result.file} (${result.bytes} bytes)`)
        return formatExportReport(result, stats, preview.slice(0, 1200))
      },
    }),
  )

  disposers.push(
    registerTool(ctx, {
      name: 'quick_copy_preview',
      description: 'Preview what a quick copy export would contain: message count, structure stats and the rendered Markdown, without writing any file.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['conversation'],
        properties: {
          conversation: { type: 'string', description: 'Conversation text with speaker lines like "User:" and "Assistant:"' },
          selector: { type: 'string', description: 'Messages to include: "all" (default) or 1-based ranges like "1,3-5"' },
        },
      },
      async execute(args) {
        const all = parseConversation(args.conversation)
        const picked = selectMessages(all, args.selector ?? 'all')
        const stats = structureStats(picked)
        return [`Stats: ${stats.messages} messages · ${stats.chars} chars · ${stats.codeBlocks} code blocks · ${stats.tableRows} table rows`, '', renderMarkdown(picked)].join('\n')
      },
    }),
  )

  disposers.push(
    registerCommand(ctx, {
      name: 'copy-export',
      description: 'Export a pasted conversation: /copy-export [md|txt|docx] [selector] — paste conversation text after a blank line',
      input: '[md|txt|docx] [selector]',
      handler: async (raw, invocation) => {
        const text = String(raw ?? '')
        const newline = text.indexOf('\n')
        const head = (newline === -1 ? text : text.slice(0, newline)).trim().split(/\s+/).filter(Boolean)
        const rest = newline === -1 ? '' : text.slice(newline + 1).trim()
        if (!rest) return 'Usage: /copy-export docx 1-4  (then the conversation on the following lines)'
        const format = FORMATS.includes(head[0]) ? head[0] : 'md'
        const selector = head[0] && FORMATS.includes(head[0]) ? head[1] : head[0]
        const messages = selectMessages(parseConversation(rest), selector || 'all')
        if (!messages.length) return 'No messages matched the selector.'
        const result = await writeExport(workspacePath(invocation), messages, { format })
        return `Exported ${messages.length} messages to ${result.file} (${result.bytes} bytes)`
      },
    }),
  )

  return () => {
    for (const dispose of disposers) {
      try {
        dispose?.()
      } catch {
        // best effort
      }
    }
  }
}