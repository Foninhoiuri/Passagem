import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { File06, Folder, Globe01, MusicNote01 } from '@untitledui/icons'
import { pieces, type Kind } from '@/utils/kind'
import { conteudo, pdf, PDF_MINI, type Conteudo, type Fonte } from '@/utils/previa'

const size = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`
const LEGIVEL = ['table', 'doc', 'sheet', 'slides', 'zip', 'text', 'code', 'markdown']

const caminho = (u: URL) => { try { return decodeURI(u.pathname === '/' ? '' : u.pathname) } catch { return u.pathname } }
/** Conteúdo de outra pessoa nunca derruba a página: se um pedaço falhar ao desenhar, só ele vira aviso. */
export class Protege extends Component<{ children: ReactNode; falha: ReactNode }, { caiu: boolean }> {
  state = { caiu: false }
  static getDerivedStateFromError() { return { caiu: true } }
  render() { return this.state.caiu ? this.props.falha : this.props.children }
}

export function Tabela({ linhas }: { linhas: string[][] }) {
  const cols = linhas.reduce((n, l) => Math.max(n, l.length), 0)
  return <table className="previa-tabela"><tbody>{linhas.map((l, i) => <tr key={i}>{Array.from({ length: cols }, (_, j) => i ? <td key={j}>{l[j]}</td> : <th key={j} scope="col">{l[j]}</th>)}</tr>)}</tbody></table>
}
/** Texto simples com os endereços clicáveis. */
export function TextoComLinks({ text }: { text: string }) {
  return <pre>{pieces(text).map((p, i) => p.href ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a> : p.text)}</pre>
}
export function Arquivos({ c }: { c: Extract<Conteudo, { arquivos: unknown }> }) {
  return <ul className="previa-zip">{c.arquivos.map((a, i) => { const at = a.name.lastIndexOf('/') + 1; return <li key={i}>{at ? <Folder aria-hidden="true" /> : <File06 aria-hidden="true" />}<span><small>{a.name.slice(0, at)}</small>{a.name.slice(at)}</span><b>{size(a.size)}</b></li> })}</ul>
}

/** O que aparece na miniatura: igual para o item pronto e para o que ainda está subindo. `img`: miniatura do servidor, se houver. */
type Mini = { fonte: () => Fonte; chave: string; kind: Kind; img?: string; media?: string; texto?: string }
export function Miniatura(p: Mini) { return <Protege falha={<File06 className="thumb-file" />}><Desenho {...p} /></Protege> }
function Desenho({ fonte, chave, kind, img, media, texto }: Mini) {
  const [c, setC] = useState<Conteudo | null>(texto === undefined ? null : { texto })
  const [falhou, setFalhou] = useState(false)
  const [desenho, setDesenho] = useState('')
  // Só lê o arquivo quando o cartão aparece na tela: a lista pode ter centenas.
  const alvo = useRef<HTMLSpanElement>(null)
  const [vista, setVista] = useState(false)
  useEffect(() => {
    const el = alvo.current
    if (!el || vista) return
    const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) setVista(true) }, { rootMargin: '200px' })
    o.observe(el); return () => o.disconnect()
  }, [vista])
  const pdfAqui = vista && kind.media === 'pdf' && (falhou || !img) && fonte().size <= PDF_MINI, legivel = vista && texto === undefined && LEGIVEL.includes(kind.media)
  useEffect(() => {
    let on = true, url = ''
    if (legivel) conteudo(fonte(), kind, 2400).then(x => { if (on) setC(x) }, () => { if (on) setFalhou(true) })
    if (pdfAqui) pdf(fonte(), 1, 640).then(x => { url = x.url; if (on) setDesenho(x.url); else URL.revokeObjectURL(x.url) }, () => { if (on) setFalhou(true) })
    return () => { on = false; if (url) URL.revokeObjectURL(url) }
  // O conteúdo de um item nunca muda: a chave basta.
  }, [chave, legivel, pdfAqui]) // eslint-disable-line react-hooks/exhaustive-deps
  return <><span ref={alvo} className="thumb-vista" />{corpo()}</>

  function corpo() {
  if (kind.media === 'link') { const u = new URL(kind.body!); return <span className="thumb-link"><Globe01 aria-hidden="true" /><b>{u.host.replace(/^www\./, '')}</b><small>{caminho(u).slice(0, 80)}</small></span> }
  if (kind.media === 'pdf') return desenho ? <img src={desenho} alt="" /> : img && !falhou ? <img src={img} alt="" loading="lazy" onError={() => setFalhou(true)} /> : <File06 className="thumb-file" />
  if (kind.media === 'image') return img && !falhou ? <img src={img} alt="" loading="lazy" onError={() => setFalhou(true)} /> : <File06 className="thumb-file" />
  if (kind.media === 'video' && media && !falhou) return <video src={media + '#t=0.5'} muted playsInline preload="metadata" onError={() => setFalhou(true)} />
  if (kind.media === 'audio') return <span className="thumb-audio"><MusicNote01 aria-hidden="true" />{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ height: `${22 + Math.abs(Math.sin(i * 1.7 + chave.length)) * 60}%` }} />)}</span>
  if (falhou || !c) return falhou || kind.media === 'other' || kind.media === 'video' ? <File06 className="thumb-file" /> : null
  if ('linhas' in c) return <span className="thumb-tabela" aria-hidden="true"><Tabela linhas={c.linhas.slice(0, 9).map(l => l.slice(0, 5))} /></span>
  if ('arquivos' in c) return <span className="thumb-tabela" aria-hidden="true"><Arquivos c={{ ...c, arquivos: c.arquivos.slice(0, 7) }} /></span>
  return <span className="thumb-text" data-short={c.texto.length < 90 || undefined} aria-hidden="true">{c.texto.slice(0, 900)}</span>
}
}
