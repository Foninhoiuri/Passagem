import { useState } from 'react'
import { Check, Copy01 } from '@untitledui/icons'
import { Dialog, Modal, ModalOverlay } from 'react-aria-components'
import { Button } from '@/components/base/buttons/button'
import { copy } from '@/utils/clipboard'

/** O símbolo do Claude em raios, na cor da marca. Só enfeite do botão: o texto vem ao lado. */
export function Raios({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg className={className ? `raios ${className}` : 'raios'} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      {Array.from({ length: 8 }, (_, i) => <path key={i} d="M12 3.2v5.6" transform={`rotate(${i * 45} 12 12)`} strokeWidth={i % 2 ? 2 : 2.8} />)}
    </svg>
  )
}

/** Ligar o Claude à sala privada (conector MCP em /mcp). Claude Code: link claude-cli:// abre o terminal com o pedido pronto.
 *  Claude no site, desktop e celular: copia o endereço e abre os conectores (não existe link que preencha). Ver docs/conector-claude-mcp.md. */
export function ConectarClaude({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [copied, setCopied] = useState('')
  const [failed, setFailed] = useState(false)
  const address = `${location.origin}/mcp`, command = `claude mcp add --transport http passagem ${address}`
  const phone = matchMedia('(pointer: coarse)').matches
  const request = `Quero conectar o Passagem ao Claude Code. Rode este comando:\n${command}\nDepois me diga o que falta (reiniciar e, no Claude Code, /mcp e Authenticate).`
  const flash = async (id: string, value: string) => { try { await copy(value); setFailed(false); setCopied(id); setTimeout(() => setCopied(''), 2000) } catch { setFailed(true) } }
  const line = (id: string, value: string, label: string) => (
    <button type="button" className="claude-copy" onClick={() => void flash(id, value)} aria-label={`${label}. Copiar`}>
      {copied === id ? <Check /> : <Copy01 />}<code>{value}</code>
    </button>
  )
  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={o => { if (!o) onClose() }} isDismissable className="overlay"><Modal className="dialog"><Dialog aria-labelledby="claude-title" className="sheet-body">
      <h2 id="claude-title" className="claude-title"><Raios size={22} />Conectar o Claude</h2>
      <p className="claude-hint">Deixe o Claude ler e enviar textos e arquivos nas suas salas.</p>
      {!phone && <div className="claude-group">
        <Button size="lg" color="primary" className="claude-orange" iconLeading={Raios} href={`claude-cli://open?q=${encodeURIComponent(request)}`}>Abrir no Claude Code</Button>
        <p className="claude-hint">Abre o terminal com o pedido pronto. Dê Enter.</p>
      </div>}
      <div className="claude-group">
        <Button size="lg" color={phone ? 'primary' : 'secondary'} className={phone ? 'claude-orange' : undefined} iconLeading={phone ? Raios : undefined} href="https://claude.ai/settings/connectors" target="_blank" rel="noreferrer" onClick={() => void flash('end', address)}>Abrir os conectores do Claude</Button>
        <p className="claude-hint" role="status">{failed ? 'Não deu para copiar: toque no endereço abaixo.' : copied === 'end' ? 'Endereço copiado. Cole em Adicionar conector personalizado.' : 'Copia o endereço ao abrir. Cole em Adicionar conector personalizado.'}</p>
        {line('end', address, 'Endereço do conector')}
      </div>
      {!phone && <details className="claude-more"><summary>Mais detalhes</summary>
        <p className="claude-hint">Depois do Enter, no Claude Code: /mcp e Authenticate. Precisa já ter usado o Claude Code neste computador. O conector vale também no site, no desktop e no celular.</p>
        {line('cmd', command, 'Comando')}
      </details>}
      <div className="row end"><Button size="lg" color="secondary" onClick={onClose}>Fechar</Button></div>
    </Dialog></Modal></ModalOverlay>
  )
}
