import { useEffect, useRef, useState } from 'react'
import { Dialog, Modal, ModalOverlay } from 'react-aria-components'
import { Send01 } from '@untitledui/icons'
import { Button } from '@/components/base/buttons/button'
import { Markdown } from '@/components/Markdown'

const LANGUAGES = ['bash', 'powershell', 'javascript', 'typescript', 'python', 'json', 'sql', 'yaml', 'css', 'plaintext']
const MODES = [['markdown', 'Texto'], ['code', 'Código'], ['command', 'Comando']] as const

export function Composer({ isOpen, onClose, onSend, onDraft }: { isOpen: boolean; onClose: () => void; onSend: (text: string) => Promise<void>; onDraft: (has: boolean) => void }) {
  const [text, setText] = useState('')
  const [mode, setMode] = useState<'markdown' | 'code' | 'command'>('markdown')
  const [language, setLanguage] = useState('bash')
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { onDraft(!!text.trim()) }, [text, onDraft])
  const area = useRef<HTMLTextAreaElement>(null)
  const formatted = () => {
    if (mode === 'markdown') return text
    const fence = '`'.repeat(Math.max(3, ...(text.match(/`+/g) || []).map(s => s.length + 1)))
    return `${fence}${language}\n${text.replace(/\n$/, '')}\n${fence}`
  }
  const send = async () => {
    if (!text.trim() || busy) return
    setBusy(true); setError('')
    try { await onSend(formatted()); setText(''); setPreview(false); onClose() } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível enviar.') } finally { setBusy(false) }
  }
  return <ModalOverlay isOpen={isOpen} onOpenChange={o => { if (!o && !busy) onClose() }} isDismissable className="overlay overlay-sheet"><Modal className="sheet"><Dialog aria-labelledby="composer-title" className="sheet-body">
    <div className="row-between"><h2 id="composer-title">Escrever</h2><Button size="md" color="tertiary" onClick={onClose}>Fechar</Button></div>
    <div className="row-between">
      <div className="segmented" role="group" aria-label="Tipo de conteúdo">{MODES.map(([v, l]) => <button type="button" key={v} aria-pressed={mode === v} onClick={() => { setMode(v); if (v === 'command') setLanguage('powershell') }}>{l}</button>)}</div>
      <button type="button" className="link" aria-pressed={preview} onClick={() => setPreview(p => !p)}>{preview ? 'Voltar a escrever' : 'Ver prévia'}</button>
    </div>
    {mode !== 'markdown' && <label className="hint">Linguagem <select value={language} onChange={e => setLanguage(e.target.value)} className="language-select">{LANGUAGES.map(l => <option key={l}>{l}</option>)}</select></label>}
    <div className="editor">{preview ? <div className="editor-preview">{text.trim() ? <Markdown text={formatted()} /> : <p className="hint">A prévia aparece aqui.</p>}</div>
      : <textarea ref={area} autoFocus aria-label="Conteúdo para enviar" rows={8} value={text} disabled={busy} onChange={e => setText(e.target.value)} className={mode !== 'markdown' ? 'font-mono' : ''} placeholder={mode === 'markdown' ? 'Escreva ou cole. Markdown funciona.' : 'Cole aqui.'} onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void send() }
        if (mode !== 'markdown' && e.key === 'Tab') { e.preventDefault(); const a = e.currentTarget.selectionStart, b = e.currentTarget.selectionEnd; setText(text.slice(0, a) + '  ' + text.slice(b)); requestAnimationFrame(() => area.current?.setSelectionRange(a + 2, a + 2)) }
      }} />}</div>
    {error && <p role="alert" className="error">{error}</p>}
    <Button size="lg" iconLeading={Send01} isLoading={busy} isDisabled={!text.trim()} onClick={() => void send()}>Enviar</Button>
  </Dialog></Modal></ModalOverlay>
}
