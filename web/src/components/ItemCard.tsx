import { useMemo, useRef } from 'react'
import { Check, Copy01, Download01, LinkExternal01, PlayCircle, Trash01 } from '@untitledui/icons'
import { Button } from '@/components/base/buttons/button'
import { Miniatura } from '@/components/Previa'
import { useVoo } from '@/components/Materializar'
import { Timer } from '@/components/Timer'
import { fileKind, textKind, type Kind } from '@/utils/kind'
import { fonteSala } from '@/utils/previa'

export type Item = { id: string; kind: 'text' | 'file'; name?: string; size?: number; text?: string; at: number; expiresAt: number }
export const itemKind = (it: Item): Kind => it.kind === 'text' ? textKind(it.text || '') : fileKind(it.name || '', it.size || 0)
export const itemTitle = (it: Item, k: Kind) => it.kind === 'file' ? it.name || 'Arquivo' : (k.body || '').slice(0, 2000).trim().split('\n')[0].replace(/^#+ |[*`]/g, '').slice(0, 80) || 'Texto'
export const fmtSize = (n = 0) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`
export const isText = (k: Kind) => k.media === 'text' || k.media === 'code' || k.media === 'markdown'

/** Conteúdo em texto de um item da sala, só o começo. Vira texto na tela, nunca é executado. */
export async function readText(code: string, it: Item, max: number) {
  if (it.kind === 'text') return (itemKind(it).body || '').slice(0, max)
  return new TextDecoder().decode(await fonteSala(code, it.id, it.size || 0).read(0, Math.min(it.size || 0, max)))
}

function Thumb({ code, item, kind }: { code: string; item: Item; kind: Kind }) {
  const at = `/api/${code}`
  return <span className="thumb" data-media={kind.media}>
    <Miniatura chave={item.id} kind={kind} fonte={() => fonteSala(code, item.id, item.size || 0)} img={kind.media === 'image' || kind.media === 'pdf' ? `${at}/thumbnail/${item.id}` : undefined} media={`${at}/media/${item.id}`} texto={item.kind === 'text' ? (kind.body || '').slice(0, 900) : undefined} />
    {kind.media === 'video' && <PlayCircle className="thumb-play" aria-hidden="true" />}
    <span className="thumb-kind">{kind.label}</span>
  </span>
}

type Props = { code: string; item: Item; ttlMs: number; skew: number; copied: boolean; born: boolean; onOpen: () => void; onCopy: (text: string) => void; onDelete: () => void }
/** Moldura única: miniatura com a etiqueta do tipo, nome, timer e as mesmas ações, seja qual for o conteúdo. */
export function ItemCard({ code, item, ttlMs, skew, copied, born, onOpen, onCopy, onDelete }: Props) {
  const card = useRef<HTMLElement>(null)
  useVoo(card, born)
  const kind = useMemo(() => itemKind(item), [item.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const title = itemTitle(item, kind), size = item.kind === 'file' ? item.size : new Blob([item.text || '']).size
  return <article ref={card} className="item">
    {kind.media === 'link' ? <a className="item-open" href={kind.body} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${kind.body} em nova aba`}><Thumb code={code} item={item} kind={kind} /></a>
      : <button type="button" className="item-open" onClick={onOpen} aria-label={`Abrir prévia de ${title}, ${kind.label}`}><Thumb code={code} item={item} kind={kind} /></button>}
    <div className="item-info"><p className="item-title" title={title}>{title}</p><p className="hint">{fmtSize(size)}</p></div>
    <Timer end={item.expiresAt} totalMs={ttlMs} skew={skew} />
    <div className="row item-actions">
      {kind.media === 'link' && <Button size="md" iconLeading={LinkExternal01} href={kind.body!} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${title}`}>Abrir</Button>}
      {item.kind === 'file' ? <Button size="md" color="secondary" iconLeading={Download01} href={`/api/${code}/file/${item.id}`} aria-label={`Baixar ${title}`}>Baixar</Button> : <Button size="md" color="secondary" iconLeading={copied ? Check : Copy01} onClick={() => onCopy(kind.body || '')} aria-label={`Copiar ${title}`}>{kind.media === 'link' ? undefined : copied ? 'Copiado' : 'Copiar'}</Button>}
      <Button size="md" color="tertiary" iconLeading={Trash01} onClick={onDelete} aria-label={`Apagar ${title}`} />
    </div>
  </article>
}
