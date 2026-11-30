export async function copy(text: string) {
  lastSeen = text
  try { await navigator.clipboard.writeText(text) } catch {
    const el = document.createElement('textarea')
    el.value = text
    el.style.position = 'fixed'
    el.style.opacity = '0'
    document.body.append(el)
    el.select()
    const ok = document.execCommand('copy')
    el.remove()
    if (!ok) throw new Error('Não foi possível copiar. Selecione o texto e copie manualmente.')
  }
}

export type Clip = { files: File[]; text: string }
// Só em memória: serve para não oferecer de novo o mesmo conteúdo, nem o que este app copiou.
let lastSeen = ''
export const clipKey = (c: Clip) => c.files.length ? c.files.map(f => f.type + f.size).join() : c.text
export function markSeen(clip: Clip) { lastSeen = clipKey(clip) }
const stamp = () => new Date().toLocaleTimeString('pt-BR').replace(/\D/g, '')

// Planilha e editor mandam texto e uma imagem do texto: o texto vence. Copiar arquivo manda o nome como texto: o arquivo vence.
function oneKind(c: Clip): Clip {
  const names = c.files.map(f => f.name), onlyNames = c.text.trim().split(/\r?\n/).every(l => names.includes(l.trim()))
  return !c.files.length || !c.text.trim() ? c : onlyNames ? { files: c.files, text: '' } : { files: [], text: c.text }
}

/** Lê a área de transferência. Exige um gesto ou permissão já dada; quem chama trata a recusa. */
export async function readClipboard(): Promise<Clip> {
  if (!navigator.clipboard) throw new Error('Este navegador não deixa ler a área de transferência.')
  if (!navigator.clipboard.read) return { files: [], text: await navigator.clipboard.readText() }
  const files: File[] = []
  let text = ''
  for (const item of await navigator.clipboard.read()) {
    const image = item.types.find(t => /^image\/(png|jpeg|webp|gif)$/.test(t))
    if (image) { const b = await item.getType(image); files.push(new File([b], `colado-${stamp()}.${image.slice(6).replace('jpeg', 'jpg')}`, { type: image })) }
    if (item.types.includes('text/plain')) text += await (await item.getType('text/plain')).text()
  }
  return oneKind({ files, text })
}
/** Detecta sem perguntar nada: só onde a permissão já foi concedida e só conteúdo novo. */
export async function peekClipboard(): Promise<Clip | null> {
  try {
    const p = await navigator.permissions.query({ name: 'clipboard-read' as PermissionName })
    if (p.state !== 'granted' || !document.hasFocus()) return null
    const clip = await readClipboard()
    return (clip.files.length || clip.text.trim()) && clipKey(clip) !== lastSeen ? clip : null
  } catch { return null }
}
export function clipFromPaste(e: ClipboardEvent): Clip {
  return oneKind({ files: Array.from(e.clipboardData?.files || []), text: e.clipboardData?.getData('text/plain') || '' })
}
export const typingIn = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, textarea, [contenteditable]')
export { roomCode } from './room-code'
