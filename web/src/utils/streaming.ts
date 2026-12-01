import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, requestHeaders } from '@/utils/api'
import { fileKind } from '@/utils/kind'
import { miniatura } from '@/utils/previa'

/** O que a sala sabe de um streaming. */
export type Stream = { id: string; name: string; size: number; thumb: boolean; at: number; delivered: number; limit: number; ending: boolean; online: boolean; pulls: { progress: number }[] }
type Mine = { id: string; key: string; file: File; thumb: string; alive: boolean; known: string[]; limit: number; delivered: number }
const MIN = 256 * 1024, MAX = 8 * 1048576
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Oferece arquivos que ficam neste aparelho: só saem daqui quando alguém clica em baixar. */
export function useStreams(code: string, onError: (m: string) => void, onDelivered: () => void, onEnd: (name: string) => void) {
  const list = useRef(new Map<string, Mine>())
  const [ids, setIds] = useState<string[]>([])
  const [opening, setOpening] = useState(0)
  const [failed, setFailed] = useState<{ file: File; why: string }[]>([])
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
        if (!m.alive || (e instanceof ApiError && [403, 404, 410].includes(e.status))) return
        // Servidor pediu calma: espera o tempo dele, sem gastar as tentativas.
        if (e instanceof ApiError && e.status === 429) { await wait(Math.min(15, Math.max(2, e.retryAfter)) * 1000); continue }
        if (++fails > 12) { cb.current.onError(`A conexão falhou ao passar ${m.file.name}. Quem baixava pode retomar o download.`); return }
        await wait(Math.min(4000, 300 * fails)); step = Math.max(MIN, Math.round(step / 2))
        // Queda no meio de um pedaço: pergunta até onde chegou e continua dali.
        try { offset = (await api(url, { headers: key })).offset } catch (x) { if (x instanceof ApiError && [403, 404, 410].includes(x.status)) return }
      }
    }
  }, [code, drop])

  const watch = useCallback(async (m: Mine) => {
    while (m.alive) {
      try {
        const r: { delivered: number; pulls: { id: string; offset: number; end: number }[] } = await api(`/api/${code}/streams/${m.id}/next?known=${m.known.slice(-30).join(',')}`, { headers: { 'x-stream-key': m.key } })
        m.delivered = r.delivered
        for (const p of r.pulls) { m.known.push(p.id); void serve(m, p) }
      } catch (e) {
        if (!m.alive) return
        // Chegou ao número de downloads escolhido: acabou bem, não reabre.
        if (e instanceof ApiError && e.status === 410) { drop(m, false); cb.current.onEnd(m.file.name); return }
        if (e instanceof ApiError && e.status === 404) {
          // O servidor esqueceu (reinício ou aba suspensa): oferece de novo, sem a pessoa perceber.
          // O limite que falta vai no mesmo pedido: nunca existe um instante sem ele.
          const left = m.limit ? m.limit - m.delivered : 0
          list.current.delete(m.id)
          if (m.limit && left <= 0) { m.alive = false; sync(); cb.current.onEnd(m.file.name); return }
          try { const n = await api(`/api/${code}/streams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: m.file.name, size: m.file.size, thumb: m.thumb, limit: left }) }); m.id = n.id; m.key = n.key; m.known = []; m.limit = left; m.delivered = 0; list.current.set(m.id, m); sync(); continue }
          catch (x) { if (x instanceof ApiError && [401, 404, 409].includes(x.status)) { m.alive = false; sync(); setFailed(l => [...l, { file: m.file, why: x.message }]); return } list.current.set(m.id, m) }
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
        const m: Mine = { id, key, file, thumb, alive: true, known: [], limit: 0, delivered: 0 }
        list.current.set(id, m); sync(); void watch(m)
      } catch (e) { const why = e instanceof Error ? e.message : 'Sem conexão. Tente novamente.'; setFailed(l => [...l, { file, why }]) } finally { setOpening(n => n - 1) }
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
  const retry = useCallback((file: File, again: boolean) => { setFailed(l => l.filter(f => f.file !== file)); if (again) void open([file]) }, [open])
  /** O que a sala já sabe: a contagem de entregues vem do servidor. */
  const note = useCallback((l: Stream[]) => { for (const s of l) { const m = list.current.get(s.id); if (m) { m.delivered = Math.max(m.delivered, s.delivered); m.limit = s.limit } } }, [])
  return { note, failed, retry, setLimit, ids, opening, open, stop: (id: string) => { const m = list.current.get(id); if (m) drop(m, true) }, fileOf: (id: string) => list.current.get(id)?.file }
}
