// Que tipo de conteúdo é este? Arquivo: pela extensão. Texto colado: pelo bloco de código ou por sinais da linguagem.
export type Media = 'image' | 'pdf' | 'markdown' | 'code' | 'text' | 'other'
/** label: o que aparece na etiqueta; lang: nome para o realce; body: o conteúdo sem a cerca de código. */
export type Kind = { media: Media; label: string; lang: string; body?: string }

const CODE: Record<string, string> = { py: 'python', js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', json: 'json', html: 'xml', htm: 'xml', xml: 'xml', css: 'css', sql: 'sql', sh: 'bash', bash: 'bash', ps1: 'powershell', bat: 'plaintext', cmd: 'plaintext', yml: 'yaml', yaml: 'yaml', java: 'java', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', go: 'go', rs: 'rust', ini: 'ini', toml: 'ini', cfg: 'ini', conf: 'ini', properties: 'ini' }
const LABEL: Record<string, string> = { python: 'PY', javascript: 'JS', typescript: 'TS', json: 'JSON', xml: 'HTML', html: 'HTML', css: 'CSS', sql: 'SQL', bash: 'SH', powershell: 'PS1', yaml: 'YAML', plaintext: 'TXT' }
const PLAIN = ['txt', 'log', 'csv', 'tsv']
const MAX_PREVIEW = 50 * 1048576

export function fileKind(name: string, size: number): Kind {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '', label = ext.slice(0, 5).toUpperCase() || 'ARQ'
  const media: Media = size > MAX_PREVIEW ? 'other' : /^(png|jpe?g|webp|gif|avif|tiff?|heic|heif)$/.test(ext) ? 'image' : ext === 'pdf' ? 'pdf' : ext === 'md' ? 'markdown' : CODE[ext] ? 'code' : PLAIN.includes(ext) ? 'text' : 'other'
  return { media, label, lang: CODE[ext] || 'plaintext' }
}

function sniff(t: string): string {
  if (/^\s*[[{]/.test(t)) try { JSON.parse(t); return 'json' } catch { /* Não é JSON. */ }
  if (/^\s*<(?:!doctype|html|\?xml|svg|div|head|body|section|script)\b/i.test(t)) return 'xml'
  if (/^#!.*\bpython/.test(t) || /^[ \t]*(?:def \w+\(.*\).*:|class \w+(?:\(.*\))?:|from [\w.]+ import |if __name__ ==)/m.test(t) || /^import [\w.]+(?: as \w+)?$/m.test(t)) return 'python'
  if (/^#!.*\b(?:ba)?sh\b/.test(t)) return 'bash'
  if (/^[ \t]*(?:Get|Set|New|Remove|Invoke|Write|Start|Stop|Test)-[A-Z]\w+/m.test(t) || /^[ \t]*\$(?:env:)?\w+\s*=\s/m.test(t)) return 'powershell'
  if (/^[ \t]*(?:select\s.+\sfrom\s|insert into |update \w+ set |create (?:table|index|view) |delete from |alter table )/im.test(t)) return 'sql'
  if (/^[ \t]*(?:interface \w+ ?\{|type \w+ ?= |import type )/m.test(t) || /\b(?:const|let) \w+: ?\w+/.test(t)) return 'typescript'
  if (/^[ \t]*(?:(?:export |async )*function\b.*\(|(?:const|let|var) [\w{[].*=|import .+ from ['"]|export default )/m.test(t) || /=>\s*[{(]/.test(t)) return 'javascript'
  if (/^[ \t]*[.#@]?[\w-][\w .#:,>-]{0,120}\{\s{0,40}[\w-]{1,40}[ \t]{0,8}:[^{};]{0,200}[;}]/m.test(t)) return 'css'
  if (/^\s*(?:sudo|npm|npx|git|docker|cd|curl|pip|apt(?:-get)?|ssh|yarn|pnpm|systemctl|chmod|mkdir) \S/.test(t) && t.trim().split('\n').length <= 30) return 'bash'
  return ''
}

// Só o começo decide o tipo: texto de outra pessoa nunca pode custar caro para desenhar.
const HEAD = 4096
export function textKind(text: string): Kind {
  const body = text.trim(), open = /^(`{3,})(\w{0,20})\n/.exec(body), close = open ? '\n' + open[1] : ''
  // Um bloco de código só, de ponta a ponta.
  if (open && body.length > open[0].length && body.endsWith(close) && body.indexOf(close, open[0].length - 1) === body.length - close.length) {
    const lang = open[2] || 'plaintext'
    return { media: lang === 'plaintext' ? 'text' : 'code', label: LABEL[lang] || lang.slice(0, 5).toUpperCase(), lang, body: body.slice(open[0].length, -close.length) }
  }
  const t = text.trimStart().slice(0, HEAD).trimEnd()
  if (text.length <= HEAD && /^https?:\/\/\S+$/.test(t)) return { media: 'markdown', label: 'LINK', lang: 'plaintext', body: text }
  const markdown = /^#{1,6} \S/m.test(t) && !/^#!/.test(t) || /^```/m.test(t) || /\*\*\S[^*\n]*\*\*/.test(t) || /\[[^\]\n]+\]\(https?:[^)\s]+\)/.test(t) || /^(?:[-*] |\d+\. ).+\n(?:[-*] |\d+\. )/m.test(t) || /^\|.+\|\n\|[\s:|-]+\|/m.test(t)
  const lang = sniff(t) || (text.length > HEAD && /^[{[]\s{0,40}["{[\d]/.test(t) ? 'json' : '')
  // Um comentário "# assim" também parece título: código reconhecido vence, salvo quando há cerca de código no meio.
  if (lang && !/^```/m.test(t)) return { media: 'code', label: LABEL[lang], lang, body: text }
  return markdown ? { media: 'markdown', label: 'MD', lang: 'markdown', body: text } : { media: 'text', label: 'TXT', lang: 'plaintext', body: text }
}
