import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, requestHeaders } from '@/utils/api'
import { fileKind } from '@/utils/kind'
import { miniatura } from '@/utils/previa'

/** O que a sala sabe de um streaming. */
export type Stream = { id: string; name: string; size: number; thumb: string; at: number; delivered: number; limit: number; ending: boolean; online: boolean; pulls: { progress: number }[] }
type Mine = { id: string; key: string; file: File; thumb: string; alive: boolean; known: string[]; limit: number }
const MIN = 256 * 1024, MAX = 8 * 1048576
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Oferece arquivos que ficam neste aparelho: só saem daqui quando alguém clica em baixar. */
export function useStreams(code: string, onError: (m: string) => void, onDelivered: () => void, onEnd: (name: string) => void) {
  const list = useRef(new Map<string, Mine>())
  const [ids, setIds] = useState<string[]>([])
  const [opening, setOpening] = useState(0)
  const cb = useRef({ onError, onDelivered, onEnd }); cb.current = { onError, onDelivered, onEnd }
  const lock = useRef<{ release: () => Promise<void> } | null>(null)
  const sync = useCallback(() => {
    setIds([...list.current.keys()])
    // Tela apagada suspende a página e o streaming: pede para ficar acesa enquanto houver um aberto.
    if (list.current.size && !lock.current) void navigator.wakeLock?.request('screen').then(l => { lock.current = l; l.addEventListener('release', () => { lock.current = null }) }, () => undefined)
    if (!list.current.size) { void lock.current?.release(); lock.current = null }
  }, [])
  const drop = useCallback((m: Mine, tell: boolean) => {
    m.alive = false; list.current.delete(m.id); sync()
    if (tell) void fetch(`/api/${code}/streams/${m.id}`, { method: 'DELETE', keepalive: true, headers: requestHeaders({ 'x-stream-key': m.key }) }).catch(() => undefined)
  }, [code, sync])

  const serve = useCallback(async (m: Mine, pull: { id: string; offset: number; end: number }) => {
    const url = `/api/${code}/streams/${m.id}/pulls/${pull.id}`, key = { 'x-stream-key': m.key }
    let { offset } = pull, step = 512 * 1024, fails = 0
    while (m.alive && offset <= pull.end) {
      let data: ArrayBuffer
      try { data = await m.file.slice(offset, Math.min(offset + step, pull.end + 1)).arrayBuffer() } catch { drop(m, true); cb.current.onError(`${m.file.name} mudou ou saiu do lugar neste aparelho. O streaming foi encerrado.`); return }
      const t = performance.now()
      try {
        const r: { offset: number; done: boolean } = await api(url, { method: 'PATCH', headers: { ...key, 'Content-Type': 'application/octet-stream', 'Upload-Offset': String(offset) }, body: data })
        offset = r.offset; fails = 0
        if (r.done) { cb.current.onDelivered(); return }
        // Pedaços de uns 2 segundos: rede lenta não estoura o tempo do servidor, rede rápida não vive esperando resposta.
        step = Math.round(Math.min(MAX, Math.max(MIN, Math.min(step * 2, step * 2000 / Math.max(50, performance.now() - t)))))
      } catch (e) {
        if (!m.alive || (e instanceof ApiError && [403, 404, 410].includes(e.status)) || ++fails > 12) return
        await wait(Math.min(4000, 300 * fails)); step = Math.max(MIN, Math.round(step / 2))
        // Queda no meio de um pedaço: pergunta até onde chegou e continua dali.
        try { offset = (await api(url, { headers: key })).offset } catch (x) { if (x instanceof ApiError && [403, 404, 410].includes(x.status)) return }
      }
    }
  }, [code, drop])

  const watch = useCallback(async (m: Mine) => {
    while (m.alive) {
      try {
        const r: { pulls: { id: string; offset: number; end: number }[] } = await api(`/api/${code}/streams/${m.id}/next?known=${m.known.slice(-30).join(',')}`, { headers: { 'x-stream-key': m.key } })
        for (const p of r.pulls) { m.known.push(p.id); void serve(m, p) }
      } catch (e) {
        if (!m.alive) return
        // Chegou ao número de downloads escolhido: acabou bem, não reabre.
        if (e instanceof ApiError && e.status === 410) { drop(m, false); cb.current.onEnd(m.file.name); return }
        if (e instanceof ApiError && e.status === 404) {
          // O servidor esqueceu (reinício ou aba suspensa): oferece de novo, sem a pessoa perceber.
          list.current.delete(m.id)
          try { const n = await api(`/api/${code}/streams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: m.file.name, size: m.file.size, thumb: m.thumb }) }); m.id = n.id; m.key = n.key; m.known = []; if (m.limit) await api(`/api/${code}/streams/${m.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-stream-key': m.key }, body: JSON.stringify({ limit: m.limit }) }); list.current.set(m.id, m); sync(); continue }
          catch (x) { if (x instanceof ApiError && [401, 404, 409].includes(x.status)) { m.alive = false; sync(); return } list.current.set(m.id, m) }
        }
        await wait(2500)
      }
    }
  }, [code, drop, serve, sync])

  const open = useCallback(async (files: File[]) => {
    setOpening(n => n + files.length)
    for (const file of files) {
      try {
        if (!file.size) throw new Error(`${file.name} está vazio.`)
        const thumb = await miniatura(file, fileKind(file.name, 0))
        const { id, key } = await api(`/api/${code}/streams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: file.name, size: file.size, thumb }) })
        const m: Mine = { id, key, file, thumb, alive: true, known: [], limit: 0 }
        list.current.set(id, m); sync(); void watch(m)
      } catch (e) { cb.current.onError(e instanceof Error ? e.message : 'Não foi possível abrir o streaming.') } finally { setOpening(n => n - 1) }
    }
  }, [code, sync, watch])

  useEffect(() => {
    const bye = () => { for (const m of [...list.current.values()]) drop(m, true) }
    const onHide = (e: PageTransitionEvent) => { if (!e.persisted) bye() }
    const back = () => { if (!document.hidden) sync() }
    window.addEventListener('pagehide', onHide); document.addEventListener('visibilitychange', back)
    return () => { window.removeEventListener('pagehide', onHide); document.removeEventListener('visibilitychange', back); bye() }
  }, [drop, sync])
  const setLimit = useCallback(async (id: string, limit: number) => {
    const m = list.current.get(id)
    if (!m) throw new Error('Este streaming não está mais aberto.')
    await api(`/api/${code}/streams/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-stream-key': m.key }, body: JSON.stringify({ limit }) })
    m.limit = limit
  }, [code])
  return { setLimit, ids, opening, open, stop: (id: string) => { const m = list.current.get(id); if (m) drop(m, true) }, fileOf: (id: string) => list.current.get(id)?.file }
}
