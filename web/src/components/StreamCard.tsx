import { useRef, useState } from 'react'
import { Dialog, Modal, ModalOverlay } from 'react-aria-components'
import { Download01, File06, Settings01, Signal01, StopCircle } from '@untitledui/icons'
import { Button } from '@/components/base/buttons/button'
import { Contador } from '@/components/kit/contador'
import { Numero } from '@/components/kit/numero'
import { useVoo } from '@/components/Materializar'
import { fmtSize } from '@/components/ItemCard'
import { fileKind } from '@/utils/kind'
import { device as deviceIdValue } from '@/utils/api'
import type { Stream } from '@/utils/streaming'

/** O arquivo continua no aparelho de quem ofereceu. Clicou em baixar, ele passa direto, sem ficar no servidor. */
export function StreamCard({ code, stream, mine, born, onStop, onConfig }: { code: string; stream: Stream; mine: boolean; born: boolean; onStop: () => void; onConfig: () => void }) {
  const card = useRef<HTMLElement>(null)
  useVoo(card, born)
  const kind = fileKind(stream.name, 0), pulls = stream.pulls, live = pulls.length > 0
  const progress = live ? Math.max(...pulls.map(p => p.progress)) : 0
  const state = !stream.online ? (mine ? 'Reconectando' : 'O outro aparelho saiu do ar') : live ? (pulls.length > 1 ? `Passando para ${pulls.length} aparelhos` : 'Passando agora') : stream.ending ? 'Concluído, fechando' : stream.limit ? `Passou ${stream.delivered} de ${stream.limit}` : stream.delivered ? (stream.delivered === 1 ? 'Já passou 1 vez' : `Já passou ${stream.delivered} vezes`) : mine ? 'Esperando alguém baixar' : 'Pronto para baixar'
  return <article ref={card} className="item item-stream" data-live={live || undefined} data-off={!stream.online || undefined}>
    <span className="item-open thumb" data-media={kind.media}>
      {stream.thumb ? <img src={`/api/${code}/streams/${stream.id}/thumb`} alt="" /> : <File06 className="thumb-file" />}
      <span className="stream-ondas" aria-hidden="true"><i /><i /><i /></span>
      <span className="thumb-kind">{kind.label}</span><span className="thumb-kind stream-selo"><Signal01 aria-hidden="true" />STREAMING</span>
    </span>
    <div className="item-info"><p className="item-title" title={stream.name}>{stream.name}</p><p className="hint stream-estado" role="status">{fmtSize(stream.size)}, {state.charAt(0).toLowerCase() + state.slice(1)}</p></div>
    <span className="timer anel" role="img" aria-label={live ? `Passou ${Math.floor(progress)}%` : 'Streaming aberto'}>
      <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19.5" /><circle cx="22" cy="22" r="19.5" pathLength="1" strokeDasharray={`${progress / 100} 1`} /></svg>
      {live ? <b><Numero valor={`${Math.floor(progress)}%`} /></b> : <Signal01 className="anel-icone" aria-hidden="true" />}
    </span>
    <div className="row item-actions">
      {mine ? <><Button size="md" color="secondary" iconLeading={StopCircle} onClick={onStop} aria-label={`Encerrar streaming de ${stream.name}`}>Encerrar</Button><Button size="md" color="tertiary" iconLeading={Settings01} onClick={onConfig} aria-label={`Configurar streaming de ${stream.name}`} /></>
        : stream.online && !stream.ending ? <Button size="md" iconLeading={Download01} href={`/api/${code}/streams/${stream.id}/file?d=${deviceIdValue}`} download={stream.name} aria-label={`Baixar por streaming ${stream.name}`}>Baixar por streaming</Button>
        : <Button size="md" color="secondary" isDisabled>{stream.ending ? 'Concluído' : 'Fora do ar'}</Button>}
    </div>
  </article>
}

type Config = { stream: Stream | null; onClose: () => void; onSave: (limit: number) => Promise<void> }
/** Quando este streaming fecha: só à mão, ou depois de N downloads completos. Por tempo ele nunca fecha. */
export function StreamConfig({ stream, onClose, onSave }: Config) {
  return <ModalOverlay isOpen={!!stream} onOpenChange={o => { if (!o) onClose() }} isDismissable className="overlay"><Modal className="dialog"><Dialog aria-labelledby="stream-config" className="sheet-body">
    {stream && <ConfigForm key={stream.id} stream={stream} onClose={onClose} onSave={onSave} />}
  </Dialog></Modal></ModalOverlay>
}
function ConfigForm({ stream, onClose, onSave }: Omit<Config, 'stream'> & { stream: Stream }) {
  const least = Math.max(1, stream.delivered)
  const [limited, setLimited] = useState(stream.limit > 0)
  const [n, setN] = useState(Math.max(least, stream.limit || stream.delivered + 1))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => { setBusy(true); setError(''); try { await onSave(limited ? Math.max(least, n) : 0); onClose() } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar.') } finally { setBusy(false) } }
  return <>
    <h2 id="stream-config">Quando encerrar o streaming</h2>
    <p>{stream.name}</p>
    <div className="segmented" role="group" aria-label="Quando encerrar"><button type="button" aria-pressed={!limited} onClick={() => setLimited(false)}>Só quando eu encerrar</button><button type="button" aria-pressed={limited} onClick={() => setLimited(true)}>Depois de downloads</button></div>
    {limited && <Contador rotulo="Fechar depois de" valor={n} onChange={setN} min={least} max={999} unidade={n === 1 ? 'download completo' : 'downloads completos'} />}
    <p className="hint">{limited ? 'Só conta download que terminou. Depois do último, ele espera um pouco antes de fechar, para quem precisar retomar.' : 'Fica aberto enquanto esta página estiver aberta.'} O streaming não some em 24 h como os outros itens.{stream.delivered > 0 ? ` Já ${stream.delivered === 1 ? 'passou 1 vez' : `passou ${stream.delivered} vezes`}.` : ''}</p>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="row end"><Button size="lg" color="secondary" onClick={onClose}>Cancelar</Button><Button size="lg" isLoading={busy} onClick={() => void save()}>Salvar</Button></div>
  </>
}
