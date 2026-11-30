import { useEffect, useMemo, useState } from 'react'
import { Check, Copy01, Download01, File06, Trash01 } from '@untitledui/icons'
import { Button } from '@/components/base/buttons/button'
import { Timer } from '@/components/Timer'
import { fileKind, textKind, type Kind } from '@/utils/kind'

export type Item = { id: string; kind: 'text' | 'file'; name?: string; size?: number; text?: string; at: number; expiresAt: number }
export const itemKind = (it: Item): Kind => it.kind === 'text' ? textKind(it.text || '') : fileKind(it.name || '', it.size || 0)
export const itemTitle = (it: Item, k: Kind) => it.kind === 'file' ? it.name || 'Arquivo' : (k.body || '').slice(0, 2000).trim().split('\n')[0].replace(/^#+ |[*`]/g, '').slice(0, 80) || 'Texto'
export const fmtSize = (n = 0) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`
export const isText = (k: Kind) => k.media === 'text' || k.media === 'code' || k.media === 'markdown'

/** Começo de um arquivo de texto, sem baixar o resto. Só vira texto na tela, nunca é executado. */
export async function readText(code: string, it: Item, max: number, signal?: AbortSignal) {
  if (it.kind === 'text') return (itemKind(it).body || '').slice(0, max)
  if (!it.size) return ''
  const r = await fetch(`/api/${code}/file/${it.id}`, { headers: { Range: `bytes=0-${max - 1}` }, signal })
  if (!r.ok) throw new Error('Não foi possível abrir a prévia.')
  return r.text()
}

function Thumb({ code, item, kind }: { code: string; item: Item; kind: Kind }) {
  const [text, setText] = useState('')
  const [failed, setFailed] = useState(false)
  const textual = isText(kind)
  useEffect(() => {
    if (!textual) return
    const c = new AbortController()
    readText(code, item, 900, c.signal).then(setText).catch(() => { if (!c.signal.aborted) setFailed(true) })
    return () => c.abort()
  // Um item nunca muda de conteúdo: o id basta.
  }, [code, item.id, textual]) // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="thumb" data-media={failed ? 'other' : kind.media}>
    {failed || kind.media === 'other' ? <File06 className="thumb-file" /> : textual ? <span className="thumb-text" data-short={text.length < 90 || undefined} aria-hidden="true">{text}</span> : <img src={`/api/${code}/thumbnail/${item.id}`} alt="" loading="lazy" onError={() => setFailed(true)} />}
    <span className="thumb-kind">{kind.label}</span>
  </span>
}

type Props = { code: string; item: Item; ttlMs: number; skew: number; copied: boolean; onOpen: () => void; onCopy: (text: string) => void; onDelete: () => void }
/** Moldura única: miniatura com a etiqueta do tipo, nome, timer e as mesmas ações, seja qual for o conteúdo. */
export function ItemCard({ code, item, ttlMs, skew, copied, onOpen, onCopy, onDelete }: Props) {
  const kind = useMemo(() => itemKind(item), [item.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const title = itemTitle(item, kind), size = item.kind === 'file' ? item.size : new Blob([item.text || '']).size
  return <article className="item">
    <button type="button" className="item-open" onClick={onOpen} aria-label={`Abrir prévia de ${title}, ${kind.label}`}><Thumb code={code} item={item} kind={kind} /></button>
    <div className="item-info"><p className="item-title" title={title}>{title}</p><p className="hint">{fmtSize(size)}</p></div>
    <Timer end={item.expiresAt} totalMs={ttlMs} skew={skew} />
    <div className="row item-actions">
      {item.kind === 'file' ? <Button size="md" color="secondary" iconLeading={Download01} href={`/api/${code}/file/${item.id}`} aria-label={`Baixar ${title}`}>Baixar</Button> : <Button size="md" color="secondary" iconLeading={copied ? Check : Copy01} onClick={() => onCopy(kind.body || '')} aria-label={`Copiar ${title}`}>{copied ? 'Copiado' : 'Copiar'}</Button>}
      <Button size="md" color="tertiary" iconLeading={Trash01} onClick={onDelete} aria-label={`Apagar ${title}`} />
    </div>
  </article>
}
