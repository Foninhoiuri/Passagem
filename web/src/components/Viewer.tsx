import { useEffect, useState } from 'react'
import { Check, Copy01, Download01, File06, XClose } from '@untitledui/icons'
import { Dialog, Modal, ModalOverlay } from 'react-aria-components'
import { Button } from '@/components/base/buttons/button'
import { fmtSize, isText, itemKind, itemTitle, readText, type Item } from '@/components/ItemCard'
import { Markdown } from '@/components/Markdown'
import { api } from '@/utils/api'

const MAX_TEXT = 256 * 1024
const message = (e: unknown) => e instanceof Error ? e.message : 'Não foi possível abrir a prévia.'

function Body({ code, item }: { code: string; item: Item }) {
  const kind = itemKind(item), textual = isText(kind), pdf = kind.media === 'pdf'
  const [text, setText] = useState<string | null>(null)
  const [pages, setPages] = useState<{ pages: number; maxPreviewPage: number } | null>(null)
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  useEffect(() => {
    const c = new AbortController(), fail = (e: unknown) => { if (!c.signal.aborted) setError(message(e)) }
    if (textual) readText(code, item, MAX_TEXT, c.signal).then(setText).catch(fail)
    if (pdf) api(`/api/${code}/preview/${item.id}`, { signal: c.signal }).then(setPages).catch(fail)
    return () => c.abort()
  }, [code, item.id, textual, pdf]) // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <p role="alert" className="error viewer-note">{error} O original continua disponível para baixar.</p>
  if (kind.media === 'other') return <div className="viewer-note"><File06 className="viewer-file" /><p>Este tipo de arquivo não tem prévia. Baixe para abrir.</p></div>
  if (kind.media === 'image') return <img className="viewer-image" src={`/api/${code}/thumbnail/${item.id}`} alt={`Prévia de ${item.name}`} onError={() => setError('A prévia desta imagem não está disponível.')} />
  if (pdf) return !pages ? <p role="status" className="viewer-note">Abrindo…</p> : <>
    <img key={page} className="viewer-page" src={page === 1 ? `/api/${code}/thumbnail/${item.id}` : `/api/${code}/preview/${item.id}/page/${page}`} alt={`Página ${page} de ${item.name}`} onError={() => setError('Esta página não pôde ser carregada.')} />
    <div className="viewer-pages"><Button size="md" color="secondary" isDisabled={page === 1} onClick={() => setPage(n => n - 1)}>Anterior</Button><span aria-live="polite">{page} de {pages.pages}</span><Button size="md" color="secondary" isDisabled={page >= pages.maxPreviewPage} onClick={() => setPage(n => n + 1)}>Próxima</Button></div>
  </>
  if (text === null) return <p role="status" className="viewer-note">Abrindo…</p>
  const fence = '`'.repeat(Math.max(3, ...(text.match(/`+/g) || []).map(s => s.length + 1)))
  return <div className="viewer-text" data-media={kind.media}>
    {kind.media === 'text' ? <pre>{text}</pre> : <Markdown text={kind.media === 'code' ? `${fence}${kind.lang}\n${text}\n${fence}` : text} />}
    {(item.kind === 'file' ? item.size || 0 : (kind.body || '').length) > MAX_TEXT && <p className="hint">Prévia só do começo. {item.kind === 'file' ? 'Baixe' : 'Copie'} para ter o conteúdo inteiro.</p>}
  </div>
}

/** Uma prévia para todos: mesmo cabeçalho, mesma área e mesmas ações. */
export function Viewer({ code, item, copied, onCopy, onClose }: { code: string; item: Item | null; copied: boolean; onCopy: (text: string) => void; onClose: () => void }) {
  const kind = item && itemKind(item)
  return <ModalOverlay isOpen={!!item} onOpenChange={o => { if (!o) onClose() }} isDismissable className="overlay viewer-overlay"><Modal className="viewer"><Dialog aria-labelledby="viewer-title" className="viewer-dialog">
    {item && kind && <>
      <header><span className="thumb-kind">{kind.label}</span><div><h2 id="viewer-title">{itemTitle(item, kind)}</h2><p className="hint">{fmtSize(item.kind === 'file' ? item.size : new Blob([item.text || '']).size)}</p></div><button type="button" className="round" onClick={onClose} aria-label="Fechar prévia"><XClose /></button></header>
      <div className="viewer-body"><Body key={item.id} code={code} item={item} /></div>
      <footer>{item.kind === 'file' ? <Button size="lg" iconLeading={Download01} href={`/api/${code}/file/${item.id}`}>Baixar</Button> : <Button size="lg" iconLeading={copied ? Check : Copy01} onClick={() => onCopy(kind.body || '')}>{copied ? 'Copiado' : 'Copiar'}</Button>}</footer>
    </>}
  </Dialog></Modal></ModalOverlay>
}
