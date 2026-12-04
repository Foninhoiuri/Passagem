import { useEffect, useRef, useState } from 'react'
import { PauseCircle, PlayCircle, Signal01, XClose } from '@untitledui/icons'
import { Button } from '@/components/base/buttons/button'
import { Certo } from '@/components/Certo'
import { Numero } from '@/components/kit/numero'
import { Materializar, useVoo } from '@/components/Materializar'
import { Miniatura } from '@/components/Previa'
import { fileKind } from '@/utils/kind'
import { fonteLocal } from '@/utils/previa'
import { onda } from '@/utils/magia'
import { api, requestHeaders } from '@/utils/api'

export type Upload = { id: string; file: File; preview?: string; media?: string; progress: number; loaded?: number; rate?: number; itemId?: string; status: 'queued' | 'uploading' | 'complete' | 'failed' | 'paused'; error?: string }
const size = (n: number) => n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`

export function useUploads(code: string, maxFileMb: number, onComplete: (id: string, local: string) => void) {
  const [uploads, setUploads] = useState<Upload[]>([])
  const requests = useRef(new Map<string, XMLHttpRequest>())
  const transfers = useRef(new Map<string, { controller: AbortController; uploadId?: string; key?: string }>())
  const mounted = useRef(true)
  const urls = useRef(new Set<string>())
  const savedTransfers = useRef(new Map<string, {uploadId: string; key: string}>())
  const update = (id: string, patch: Partial<Upload>) => setUploads(old => old.map(u => u.id === id ? { ...u, ...patch } : u))

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; transfers.current.forEach(t => t.controller.abort()); requests.current.forEach(x => x.abort()); urls.current.forEach(url => URL.revokeObjectURL(url)) } }, [])

  const remember = (key: string, id?: string) => { try { if (id) sessionStorage.setItem(key, id); else sessionStorage.removeItem(key) } catch { /* Resume in this page still works if storage is unavailable. */ } }
  async function upload(item: Upload) {
    if (transfers.current.has(item.id)) return
    const transfer = { controller: new AbortController(), uploadId: undefined as string | undefined, key: undefined as string | undefined }
    transfers.current.set(item.id, transfer)
    update(item.id, { status: 'uploading', error: undefined })
    const signal = transfer.controller.signal
    try {
      const sample = await new Blob([item.file.slice(0, 65536), item.file.slice(Math.max(0, item.file.size - 65536)), String(item.file.size), item.file.name, String(item.file.lastModified)]).arrayBuffer()
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', sample)), b => b.toString(16).padStart(2, '0')).join('')
      const key = `passagem-resume:${code}:${digest}`
      transfer.key = key
      let saved: string | null = null
      try { saved = sessionStorage.getItem(key) } catch { /* Optional persistence. */ }
      let state
      if (saved) {
        try { state = await api(`/api/${code}/uploads/${saved}`, { signal }) }
        catch (e) { if ((e as {status?: number}).status !== 404) throw e; remember(key) }
      }
      if (!state) state = await api(`/api/${code}/uploads`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: item.file.name || 'colado.png', size: item.file.size, type: item.file.type || 'application/octet-stream' }) })
      if (state.complete) { remember(key); update(item.id, { status: 'complete', progress: 100, itemId: String(state.item.id) }); onComplete(String(state.item.id), item.id); return }
      const uploadId = String(state.id), chunkSize = Math.min(Number(state.chunkSize), 16 * 1048576)
      if (!Number.isSafeInteger(chunkSize) || chunkSize <= 0) throw new Error('Tamanho de parte inválido. Atualize a página.')
      transfer.uploadId = uploadId; savedTransfers.current.set(item.id, {uploadId,key}); remember(key, uploadId)
      let offset = Number(state.offset)
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > item.file.size) throw new Error('Posição de envio inválida.')
      update(item.id, { progress: item.file.size ? Math.floor(offset * 100 / item.file.size) : 0 })
      const mark = { at: performance.now(), loaded: offset }
      let rate = 0
      while (offset < item.file.size) {
        if (signal.aborted) throw new DOMException('Pausado', 'AbortError')
        const from = offset, chunk = item.file.slice(from, Math.min(from + chunkSize, item.file.size))
        const result = await new Promise<{ offset: number }>((resolve, reject) => {
          const x = new XMLHttpRequest(); requests.current.set(item.id, x)
          x.open('PATCH', `/api/${code}/uploads/${uploadId}`); x.timeout = 120000
          for (const [k,v] of Object.entries(requestHeaders({ 'Upload-Offset': String(from), 'Content-Type': 'application/octet-stream' }))) x.setRequestHeader(k,v)
          x.upload.onprogress = e => {
            const now = performance.now(), loaded = from + e.loaded
            // Velocidade média dos últimos segundos: um pico não vira promessa.
            if (now - mark.at > 400) { const fresh = (loaded - mark.loaded) / ((now - mark.at) / 1000); rate = rate ? rate * 0.7 + fresh * 0.3 : fresh; mark.at = now; mark.loaded = loaded }
            update(item.id, { progress: Math.min(99, loaded * 100 / item.file.size), loaded, rate })
          }
          const abort = () => { x.abort(); reject(new DOMException('Pausado', 'AbortError')) }
          signal.addEventListener('abort', abort, { once: true })
          x.onloadend = () => { signal.removeEventListener('abort', abort); requests.current.delete(item.id) }
          x.onload = () => {
            let data: { erro?: string; offset?: number } = {}
            try { data = JSON.parse(x.responseText) } catch { /* Cloudflare may return HTML. */ }
            if (x.status >= 200 && x.status < 300 && Number.isSafeInteger(data.offset) && data.offset! > from) resolve({ offset: data.offset! })
            else reject(new Error(data.erro || 'Envio interrompido. Use Retomar para continuar de onde parou.'))
          }
          x.onerror = x.ontimeout = () => reject(new Error('Conexão interrompida. Use Retomar para continuar de onde parou.'))
          x.onabort = () => reject(new DOMException('Pausado', 'AbortError'))
          x.send(chunk)
        })
        offset = result.offset
      }
      const completed = await api(`/api/${code}/uploads/${uploadId}/complete`, { method: 'POST', signal })
      remember(key); update(item.id, { status: 'complete', progress: 100, itemId: String(completed.id) }); onComplete(String(completed.id), item.id)
    } catch (e) {
      if (!mounted.current) return
      update(item.id, { status: signal.aborted ? 'paused' : 'failed', error: signal.aborted ? undefined : e instanceof Error ? e.message : 'Não foi possível enviar. Tente retomar.' })
    } finally { transfers.current.delete(item.id); requests.current.delete(item.id) }
  }

  function select(files: File[]) {
    const items = files.map(file => {
      // Only raster images get local previews: never execute HTML or SVG uploads.
      const preview = /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name) && file.size <= 20 * 1048576 ? URL.createObjectURL(file) : undefined
      const media = /\.(mp4|m4v|mov|webm)$/i.test(file.name) ? URL.createObjectURL(file) : undefined
      if (media) urls.current.add(media)
      if (preview) urls.current.add(preview)
      return { id: crypto.randomUUID(), file, preview, media, progress: 0, status: 'queued' as const }
    })
    setUploads(old => [...old, ...items])
    for (const item of items) {
      if (item.file.size > maxFileMb * 1048576) update(item.id, { status: 'failed', error: `O limite é ${maxFileMb} MB por arquivo.` })
      else void upload(item)
    }
  }

  async function remove(item: Upload) {
    const transfer = transfers.current.get(item.id)
    const saved = savedTransfers.current.get(item.id)
    transfer?.controller.abort(); requests.current.get(item.id)?.abort()
    if (transfer?.uploadId || saved?.uploadId) {
      try {
        for (let n=0;n<4;n++) {
          try { await api(`/api/${code}/uploads/${transfer?.uploadId || saved?.uploadId}`, { method: 'DELETE' }); break }
          catch (e) { if ((e as {status?:number}).status !== 409 || n===3) throw e; await new Promise(resolve => setTimeout(resolve,200)) }
        }
      } catch { /* Interrupted parts expire if the network is unavailable. */ }
    }
    if (transfer?.key || saved?.key) remember(transfer?.key || saved!.key)
    savedTransfers.current.delete(item.id)
    for (const url of [item.preview, item.media]) if (url) { URL.revokeObjectURL(url); urls.current.delete(url) }
    setUploads(old => old.filter(u => u.id !== item.id))
  }

  // Concluído: dá tempo de a miniatura terminar de se abrir e cede o lugar ao item de verdade.
  const prontos = uploads.filter(u => u.status === 'complete').map(u => u.id).join()
  useEffect(() => {
    if (!prontos) return
    const t = setTimeout(() => setUploads(old => old.filter(u => { if (!prontos.includes(u.id)) return true; for (const url of [u.preview, u.media]) if (url) { URL.revokeObjectURL(url); urls.current.delete(url) } return false })), 1700)
    return () => clearTimeout(t)
  }, [prontos])
  const active = uploads.filter(u => u.status === 'uploading' || u.status === 'queued')
  const total = active.reduce((n, u) => n + u.file.size, 0)
  const progress = active.length ? active.reduce((n, u) => n + u.progress * (total ? u.file.size / total : 1 / active.length), 0) : null
  const pause = (id: string) => transfers.current.get(id)?.controller.abort()
  return { uploads, select, upload, pause, remove, update, progress, maxFileMb }
}

const left = (s: number) => s < 60 ? `${Math.max(1, Math.round(s))} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1).replace('.', ',')} h`

/** O arquivo chegando de outro aparelho: mesmo véu de glifos do envio, aberto pela porcentagem que o servidor já recebeu. */
export function ChegandoCard({ item }: { item: { name: string; size: number; offset: number } }) {
  const card = useRef<HTMLElement>(null)
  useVoo(card, true)
  const kind = fileKind(item.name, item.size), pct = item.size ? Math.min(99, item.offset / item.size * 100) : 0
  return <article ref={card} className="item item-envio" aria-label={`Chegando ${item.name}`}>
    <span className="item-open thumb" data-media={kind.media}>
      <Materializar progress={pct} frozen={false} />
      <span className="varredura" style={{ bottom: `${pct}%` }} />
      <span className="thumb-kind">{kind.label}</span>
    </span>
    <div className="item-info"><p className="item-title" title={item.name}>{item.name}</p><p className="hint">Chegando, {size(item.size)}</p></div>
    <span className="timer anel" role="progressbar" aria-valuenow={Math.floor(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`Chegada de ${item.name}`}>
      <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19.5" /><circle cx="22" cy="22" r="19.5" pathLength="1" strokeDasharray={`${pct / 100} 1`} /></svg>
      <b><Numero valor={`${Math.floor(pct)}%`} /></b>
    </span>
  </article>
}

/** O item subindo, na mesma moldura do item pronto: nasce no portal e a miniatura se materializa com a porcentagem. */
export function UploadCard({ up, item, onStream }: { up: ReturnType<typeof useUploads>; item: Upload; onStream: (f: File) => void }) {
  const card = useRef<HTMLElement>(null)
  const kind = fileKind(item.file.name || 'colado.png', item.file.size), done = item.status === 'complete', stuck = item.status === 'failed' || item.status === 'paused'
  useVoo(card, true)
  useEffect(() => { if (done) { const t = setTimeout(() => onda(card.current), 500); return () => clearTimeout(t) } }, [done])
  const tooBig = item.file.size > up.maxFileMb * 1048576
  const rest = item.rate && !done && !stuck ? (item.file.size - (item.loaded || 0)) / item.rate : 0
  return <article ref={card} className="item item-envio" data-status={item.status} aria-label={`Enviando ${item.file.name}`}>
    <span className="item-open thumb" data-media={kind.media}>
      <Miniatura fonte={() => fonteLocal(item.file)} chave={item.id} kind={kind} img={kind.media === 'image' ? item.preview : undefined} media={item.media} />
      <Materializar progress={done ? 101 : item.progress} frozen={stuck} />
      {!done && !stuck && <span className="varredura" style={{ bottom: `${item.progress}%` }} />}
      <span className="thumb-kind">{kind.label}</span>
    </span>
    <div className="item-info"><p className="item-title" title={item.file.name}>{item.file.name}</p>
      {item.error ? <p role="alert" className="error">{item.error}</p> : <p className="hint">{done ? 'Passou' : item.status === 'paused' ? `Pausado em ${size(item.loaded || 0)}` : item.rate ? <>{size(item.rate)}/s{rest > 1 ? <>, falta {left(rest)}</> : null}</> : size(item.file.size)}</p>}</div>
    <span className="timer anel" data-done={done || undefined} data-ending={item.status === 'failed' || undefined} role="progressbar" aria-valuenow={Math.floor(item.progress)} aria-valuemin={0} aria-valuemax={100} aria-label={`Envio de ${item.file.name}`}>
      <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19.5" /><circle cx="22" cy="22" r="19.5" pathLength="1" strokeDasharray={`${item.progress / 100} 1`} /></svg>
      {done ? <Certo className="anel-ok" /> : <b><Numero valor={`${Math.floor(item.progress)}%`} /></b>}
    </span>
    <div className="row item-actions">
      {item.status === 'failed' && <Button size="md" iconLeading={Signal01} onClick={() => { void up.remove(item); onStream(item.file) }} aria-label={`Passar por streaming ${item.file.name}`}>Streaming</Button>}
      {stuck && !tooBig ? <Button size="md" color="secondary" iconLeading={PlayCircle} onClick={() => void up.upload(item)} aria-label={`Retomar envio de ${item.file.name}`}>Retomar</Button>
        : !stuck && <Button size="md" color="secondary" iconLeading={PauseCircle} isDisabled={item.status !== 'uploading'} onClick={() => up.pause(item.id)} aria-label={`Pausar envio de ${item.file.name}`}>{done ? 'Enviado' : 'Pausar'}</Button>}
      <Button size="md" color="tertiary" iconLeading={XClose} isDisabled={done} onClick={() => void up.remove(item)} aria-label={`Cancelar envio de ${item.file.name}`} />
    </div>
  </article>
}
