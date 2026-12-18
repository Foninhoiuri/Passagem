import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig } from 'motion/react'
import { Check, Clipboard, Edit05, Link01, LogIn01, QrCode02, Share07, Signal01, Upload01 } from '@untitledui/icons'
import { Dialog, FileTrigger, Modal, ModalOverlay } from 'react-aria-components'
import { Button } from '@/components/base/buttons/button'
import { AnimatedListItem } from '@/components/acervo/animated-list-item'
import { BorderBeam } from '@/components/acervo/border-beam'
import { Confetti, type ConfettiRef } from '@/components/acervo/confetti'
import { Composer } from '@/components/Composer'
import { ConectarClaude, Raios } from '@/components/ConectarClaude'
import { Numero } from '@/components/kit/numero'
import { fmtSize, ItemCard, itemKind, itemTitle, type Item } from '@/components/ItemCard'
import { Protege } from '@/components/Previa'
import { Portal } from '@/components/Portal'
import { Qr } from '@/components/Qr'
import { StreamCard, StreamConfig } from '@/components/StreamCard'
import { Viewer } from '@/components/Viewer'
import { ChegandoCard, UploadCard, useUploads } from '@/components/UploadZone'
import { Shell } from '@/Shell'
import { api, ApiError, setCsrf } from '@/utils/api'
import { clipFromPaste, clipKey, copy, markSeen, roomCode, peekClipboard, readClipboard, typingIn, type Clip } from '@/utils/clipboard'
import { useDropping } from '@/utils/drop'
import { addTotal, levelOf, total } from '@/utils/game'
import { canLeave, guardLeave } from '@/utils/leave'
import { energia, onda } from '@/utils/magia'
import { useStreams, type Stream } from '@/utils/streaming'

type RoomData = { items: Item[]; incoming?: { id: string; name: string; size: number; offset: number }[]; pin: string | null; devices: number; maxFileMb: number; maxNow: number; streams: Stream[]; itemTtlHours: number; now: number; isPrivate: boolean; sharedRooms?: { code: string; pin: string | null; expiresAt: number }[] }
const fmtPin = (p: string) => p.slice(0, 3) + ' ' + p.slice(3)
const left = (t: number) => { const h = Math.max(0, (t - Date.now()) / 3600e3); return h < 1 ? `some em ${Math.max(1, Math.ceil(h * 60))} min` : `some em ${Math.ceil(h)} h` }
const message = (e: unknown) => e instanceof ApiError ? e.message : 'Sem conexão. Tente novamente.'

export function RoomView({ code, go, initial, onLogout }: { code: string; go: (c: string, clips?: Clip[]) => void; initial: Clip[]; onLogout: () => void }) {
  const [room, setRoom] = useState<RoomData | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [offline, setOffline] = useState(false)
  const [closed, setClosed] = useState<'' | 'room' | 'session'>('')
  const [invite, setInvite] = useState<{ code: string; clip: Clip }[]>([])
  const leavingWith = useRef<unknown>(null)
  const [config, setConfig] = useState('')
  const [big, setBig] = useState<File[]>([])
  const [unsent, setUnsent] = useState<string[]>([])
  const [draft, setDraft] = useState(false)
  const [slow, setSlow] = useState(false)
  const [error, setError] = useState('')
  const [offer, setOffer] = useState<Clip | null>(null)
  const [viewing, setViewing] = useState<Item | null>(null)
  const [skew, setSkew] = useState(0)
  const [composing, setComposing] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [copied, setCopied] = useState('')
  const [claude, setClaude] = useState(false)
  const [busy, setBusy] = useState('')
  const [confirm, setConfirm] = useState<{ kind: 'item'; item: Item } | { kind: 'room'; code: string } | null>(null)
  const [arrived, setArrived] = useState(0)
  const [sent, setSent] = useState(0)
  const [score, setScore] = useState(total)
  const [combo, setCombo] = useState(0)
  const [status, setStatus] = useState('')
  const known = useRef<Set<string> | null>(null)
  const mine = useRef(new Set<string>())
  // Mesma chave do cartão de envio para o item pronto: ele é trocado no lugar, sem piscar. E quem nasceu depois de a sala abrir voa do portal.
  const slots = useRef(new Map<string, string>())
  const came = useRef(new Set<string>())
  const chegando = useRef(new Set<string>()) // já vistos como "chegando": ao fechar, o cartão só vira o item, sem voar de novo
  const streamsSeen = useRef(new Set<string>() as Set<string> & { ready?: boolean })
  const party = useRef<ConfettiRef>(null)
  const wasLinked = useRef(false)
  const lastPass = useRef(0)
  const alive = useRef(true)

  const celebrate = useCallback((particleCount: number) => { void party.current?.fire({ particleCount, spread: 80, origin: { y: 0.45 }, colors: ['#7f56d9', '#bda4ff', '#ffffff'], disableForReducedMotion: true }) }, [])
  const passed = useCallback((n: number) => {
    const before = levelOf(total()), now = addTotal(n), after = levelOf(now)
    const streak = Date.now() - lastPass.current < 12000
    lastPass.current = Date.now()
    setScore(now); setCombo(c => streak ? c + n : n)
    if (after.index > before.index) { setStatus(`Nível novo: ${after.name}!`); celebrate(130) }
  }, [celebrate])
  useEffect(() => { if (!status) return; const t = setTimeout(() => setStatus(''), 6000); return () => clearTimeout(t) }, [status])
  useEffect(() => { if (!combo) return; const t = setTimeout(() => setCombo(0), 12000); return () => clearTimeout(t) }, [combo])

  const load = useCallback(async () => {
    try {
      const r: RoomData = await api(`/api/${code}`)
      if (!alive.current) return
      const fresh = known.current ? r.items.filter(i => !known.current!.has(i.id)) : []
      known.current = new Set(r.items.map(i => i.id))
      for (const i of r.incoming ?? []) chegando.current.add(i.id)
      for (const i of fresh) if (!chegando.current.has(i.id)) came.current.add(i.id)
      for (const s of r.streams) { if (!streamsSeen.current.has(s.id)) { if (streamsSeen.current.ready) came.current.add(s.id); streamsSeen.current.add(s.id) } }
      streamsSeen.current.ready = true
      // A resposta do envio pode chegar depois da consulta; espera antes de contar como recebido.
      if (fresh.length) setTimeout(() => {
        const got = fresh.filter(i => !mine.current.has(i.id))
        if (!alive.current || !got.length) return
        setStatus(got.length === 1 ? `Chegou: ${got[0].kind === 'file' ? got[0].name : 'um texto'}` : `Chegaram ${got.length} itens`)
        setArrived(n => n + got.length); passed(got.length); onda(); navigator.vibrate?.(30)
      }, 1200)
      if (r.devices > 1 && !wasLinked.current) { wasLinked.current = true; celebrate(60); onda(); setTimeout(() => onda(), 250); setStatus('Aparelhos ligados!') }
      setSkew(old => { const d = r.now - Date.now(); return Math.abs(d - old) > 2000 ? d : old }); setRoom(r); setOffline(false)
    } catch (e) {
      if (!alive.current) return
      // A tela continua montada: rascunho e envios que falharam não somem junto com a sala.
      if (e instanceof ApiError && e.status === 401 && code === '1') { setCsrf(); setClosed('session') }
      else if (e instanceof ApiError && e.status === 404) { setClosed('room'); setRoom(old => old && { ...old, items: [], streams: [], devices: 0 }) }
      else setOffline(true)
    } finally { if (alive.current) setLoaded(true) }
  }, [code, passed, celebrate])
  useEffect(() => () => { alive.current = false }, [])
  useEffect(() => { alive.current = true; if (closed) return; void load(); const t = setInterval(() => { if (!document.hidden) void load() }, 2500); return () => clearInterval(t) }, [load, closed])

  const up = useUploads(code, room?.maxFileMb ?? 5120, (id, local) => { mine.current.add(id); slots.current.set(id, local); setSent(n => n + 1); passed(1); void load() })
  const live = useStreams(code, setError, () => { setSent(n => n + 1); passed(1) }, name => { setStatus(`Streaming concluído: ${name}`); void load() })
  const sendText = async (text: string) => {
    const item = await api(`/api/${code}/text`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })
    mine.current.add(item.id); setSent(n => n + 1); passed(1); void load()
  }
  const send = async (clip: Clip) => {
    setError('')
    if (clip.files.length) {
      // O que não cabe no servidor agora pergunta se vai por streaming; o resto sobe normalmente.
      const max = room ? room.maxNow : Infinity, over = clip.files.filter(f => f.size > max)
      if (over.length) setBig(l => [...l, ...over])
      const fit = clip.files.filter(f => f.size <= max)
      return fit.length ? up.select(fit) : undefined
    }
    if (!clip.text.trim()) return setError('Não há nada copiado para enviar.')
    setBusy('text')
    // Falhou? Fica na lista de não enviados até ir ou ser descartado.
    try { await sendText(clip.text) } catch (e) { setError(message(e)); setUnsent(l => [...l, clip.text]) } finally { setBusy('') }
  }
  const pasteNow = async () => {
    setBusy('paste'); setError('')
    let clip: Clip
    try { clip = await readClipboard() } catch { setBusy(''); setError('O navegador não liberou a área de transferência. Toque em Escrever e cole lá, ou use Ctrl+V no computador.'); return }
    setBusy(''); markSeen(clip); setOffer(null); take.current(clip)
  }
  const sendRef = useRef(send); sendRef.current = send
  const ready = !!room
  const { note } = live
  useEffect(() => { if (room) note(room.streams) }, [room, note])
  // O que chega antes de a sala abrir espera a vez.
  const waitingClips = useRef<Clip[]>([...initial])
  const take = useRef((_: Clip) => {})
  take.current = clip => { const c = clip.files.length ? '' : roomCode(clip.text, location.host); if (ready && c && c !== code && c !== room?.pin) setInvite(l => [...l, { code: c, clip }]); else if (ready && !closed) void sendRef.current(clip); else if (closed) { if (clip.text.trim()) setUnsent(l => [...l, clip.text]); setError('Nada foi enviado: a sala fechou.') } else waitingClips.current.push(clip) }
  const dropping = useDropping(files => take.current({ files, text: '' }))
  // Ctrl+V em qualquer ponto envia na hora; dentro de um campo, texto é colado no campo.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const clip = clipFromPaste(e)
      if (clip.text.trim() ? typingIn(e.target) : !clip.files.length) return
      e.preventDefault(); markSeen(clip); setOffer(null); take.current(clip)
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [])
  // Vigia a área de transferência com a janela em foco. Copiar ao lado da página não gera "focus", por isso o intervalo.
  useEffect(() => {
    if (!ready || closed) return
    let on = true, reading = false
    const peek = () => { if (reading || document.hidden) return; reading = true; void peekClipboard().then(c => { reading = false; if (c && on) setOffer(old => old && clipKey(old) === clipKey(c) ? old : c) }) }
    const events = ['focus', 'pointerdown'] as const
    events.forEach(n => window.addEventListener(n, peek)); document.addEventListener('visibilitychange', peek); peek()
    const t = setInterval(peek, 1500)
    return () => { on = false; clearInterval(t); events.forEach(n => window.removeEventListener(n, peek)); document.removeEventListener('visibilitychange', peek) }
  }, [ready, closed])
  useEffect(() => { if (ready) for (const c of waitingClips.current.splice(0)) void sendRef.current(c) }, [ready])
  // Envio de um instante não mostra barra: ela só piscaria.
  const uploading = up.progress !== null && up.uploads.some(u => u.status !== 'complete' && u.file.size >= 1048576)
  const busyNow = up.progress !== null || busy === 'text'
  useEffect(() => { energia(busyNow); return () => energia(false) }, [busyNow])
  useEffect(() => { if (sent) onda() }, [sent])
  useEffect(() => { if (!uploading) { setSlow(false); return } const t = setTimeout(() => setSlow(true), 500); return () => clearTimeout(t) }, [uploading])
  const progress = slow && uploading ? up.progress : null
  const unsaved = useRef<() => boolean>(() => false)
  unsaved.current = () => live.ids.length > 0 || live.opening > 0 || live.failed.length > 0 || big.length > 0 || draft || unsent.length > 0 || invite.some(i => i !== leavingWith.current) || waitingClips.current.length > 0 || busy === 'text' || up.uploads.some(u => u.status !== 'complete')
  useEffect(() => { guardLeave(() => unsaved.current()); return () => guardLeave(null) }, [])

  const flash = async (id: string, value: string) => { try { await copy(value); setCopied(id); setTimeout(() => setCopied(''), 1500) } catch { setError('Não foi possível copiar. Selecione e copie à mão.') } }
  const share = async () => { const url = location.origin + '/' + code; if (navigator.share) { try { await navigator.share({ title: 'Passagem', url }) } catch { /* Compartilhamento cancelado. */ } } else await flash('link', url) }
  const create = async () => {
    if (!canLeave()) return
    setBusy('create')
    try { const c = (await api('/api/rooms', { method: 'POST' })).code; go(c) } catch (e) { setError(message(e)) } finally { if (alive.current) setBusy('') }
  }
  // 6 números levam o texto junto: se não for sala, ele reaparece no início. Link de sala não vira item da outra sala.
  const enter = (i: { code: string; clip: Clip }) => { leavingWith.current = i; if (canLeave()) { guardLeave(null); go(i.code, /^\d{6}$/.test(i.code) ? [i.clip] : []) } leavingWith.current = null }
  const logout = async () => { if (!canLeave()) return; try { await api('/api/logout', { method: 'POST' }); setCsrf(); onLogout() } catch (e) { setError(message(e)) } }
  const doConfirm = async () => {
    if (!confirm) return
    setBusy('confirm')
    try {
      const r = await api(confirm.kind === 'item' ? `/api/${code}/item/${confirm.item.id}` : `/api/rooms/${confirm.code}`, { method: 'DELETE' })
      setConfirm(null)
      if (r.roomClosed) { setClosed('room'); setRoom(old => old && { ...old, items: [], streams: [], devices: 0 }) } else await load()
    } catch (e) { setConfirm(null); setError(message(e)) } finally { setBusy('') }
  }

  const unsentCards = unsent.map((t, i) => <div className="offer" key={i + t.slice(0, 20)}><p><b>Não foi enviado</b></p><p className="offer-text">{t.slice(0, 160)}</p><div className="row">{!closed && <Button size="md" onClick={() => { setUnsent(l => l.filter((_, k) => k !== i)); void send({ files: [], text: t }) }}>Tentar de novo</Button>}<Button size="md" color="secondary" onClick={() => void flash('unsent' + i, t)}>{copied === 'unsent' + i ? 'Copiado' : 'Copiar'}</Button><Button size="md" color="tertiary" onClick={() => setUnsent(l => l.filter((_, k) => k !== i))}>Descartar</Button></div></div>)
  if (!room) return <Shell go={go}><div className="center">{!loaded ? <><Portal waiting /><p role="status">Abrindo sala…</p></> : <><Portal /><p role="alert">{closed === 'room' ? `Sala não encontrada ou encerrada.${waitingClips.current.length ? ' O que você colou não foi enviado.' : ''}` : closed ? 'Sua sessão terminou.' : 'Sem conexão. Tentando de novo.'}</p>{error && <p role="alert" className="error">{error}</p>}{unsentCards}<Button size="lg" onClick={() => closed === 'session' ? onLogout() : go('')}>{closed === 'session' ? 'Entrar de novo' : 'Voltar ao início'}</Button></>}</div></Shell>
  const hidden = new Set(up.uploads.map(u => u.itemId)), items = room.items.filter(i => !hidden.has(i.id))
  const linked = !offline && !closed && room.devices > 1, lv = levelOf(score)
  const level = <p className="level" title={lv.next ? `Cada item que este aparelho passa conta um ponto. Próximo nível em ${lv.next - score}.` : 'Nível máximo'}><b>Nível {lv.index + 1}: {lv.name}</b><span>{lv.next ? <>{lv.next - score === 1 ? 'falta' : 'faltam'} <Numero valor={lv.next - score} /> {lv.next - score === 1 ? 'item' : 'itens'}</> : <><Numero valor={score} /> itens</>}</span><progress value={lv.next ? score - lv.floor : 1} max={lv.next ? lv.next - lv.floor : 1} aria-label="Progresso até o próximo nível" /></p>
  return <MotionConfig reducedMotion="user"><Shell go={go} aside={level}>
    <Confetti ref={party} manualstart globalOptions={{ resize: true, useWorker: false }} className="party" aria-hidden="true" />
    <div className="room">
      <section className="stage" aria-label="Sala">
        {room.isPrivate
          ? <><div className="stage-top"><h2>Sua sala privada</h2><div className="row"><button type="button" className="round" aria-label="Entrar em outra sala" title="Entrar em outra sala" onClick={() => go('')}><LogIn01 /></button><Button size="md" color="secondary" isLoading={busy === 'create'} onClick={() => void create()}>Nova sala</Button><Button size="md" color="tertiary" onClick={() => void logout()}>Sair</Button></div></div><div className="claude-slot"><Button size="md" color="secondary" className="claude-tonal" iconLeading={Raios} onClick={() => setClaude(true)}>Conectar Claude</Button></div></>
          : <div className="stage-top">
            {room.pin ? <button type="button" className="pin" onClick={() => void flash('pin', room.pin!)} aria-label={`Código ${room.pin.split('').join(' ')}. Copiar`}><span>{fmtPin(room.pin)}</span><small>{copied === 'pin' ? 'Código copiado' : `Digite em ${location.host}`}</small></button> : <h2>Sala compartilhada</h2>}
            <div className="row"><button type="button" className="round" aria-label="Entrar em outra sala" title="Entrar em outra sala" onClick={() => go('')}><LogIn01 /></button><button type="button" className="round" aria-label="Mostrar QR code" aria-expanded={showQr} onClick={() => setShowQr(s => !s)}><QrCode02 /></button><button type="button" className="round" aria-label="Compartilhar link" onClick={() => void share()}>{copied === 'link' ? <Check /> : 'share' in navigator ? <Share07 /> : <Link01 />}</button></div>
          </div>}
        <div className="stage-portal" data-qr={(showQr && !room.isPrivate) || undefined}><Portal linked={linked} progress={progress} arrived={arrived} sent={sent} dropping={dropping} />{showQr && !room.isPrivate && <Qr value={location.origin + '/' + code} />}</div>
        <p className="stage-state" data-linked={linked || undefined}>{closed ? 'Sala fechada' : offline ? 'Sem conexão, tentando de novo' : dropping ? 'Solte para passar' : progress !== null ? <>Passando <Numero valor={`${Math.floor(progress)}%`} /></> : linked ? <><Numero valor={room.devices} /> aparelhos ligados</> : room.isPrivate ? 'Abra esta sala no outro aparelho' : 'Digite o código no outro aparelho'}</p>
        <p className="stage-news" role="status">{combo > 1 ? `${combo} seguidos! ` : ''}{status}</p>
        <div className="actions">
          <Button size="xl" iconLeading={Clipboard} isLoading={busy === 'paste'} onClick={() => void pasteNow()}>Colar</Button>
          <FileTrigger allowsMultiple onSelect={f => { if (f) void send({ files: Array.from(f), text: '' }) }}><Button size="xl" color="secondary" iconLeading={Upload01} aria-label="Escolher arquivos"><span className="wide-only">Arquivos</span></Button></FileTrigger>
          <FileTrigger allowsMultiple onSelect={f => { if (f) void live.open(Array.from(f)) }}><Button size="xl" color="secondary" iconLeading={Signal01} isLoading={live.opening > 0} aria-label="Passar por streaming"><span className="wide-only">Streaming</span></Button></FileTrigger>
          <Button size="xl" color="secondary" iconLeading={Edit05} aria-label="Escrever texto" onClick={() => setComposing(true)}><span className="wide-only">Escrever</span></Button>
        </div>
        <p className="hint wide-only">Ctrl+V ou arraste um arquivo para qualquer lugar desta página.</p>
      </section>
      <section className="feed" aria-label="Itens da sala">
        {closed && <div className="offer" role="alert"><p><b>{closed === 'room' ? 'Esta sala fechou' : 'Sua sessão terminou'}</b></p><p className="offer-text">{unsent.length || draft ? 'O que você ainda não enviou continua nesta tela. Copie antes de sair.' : closed === 'room' ? 'O último item saiu ou alguém a encerrou.' : 'Entre de novo para continuar.'}</p><div className="row"><Button size="md" onClick={() => { if (closed === 'room') go(''); else if (canLeave()) onLogout() }}>{closed === 'room' ? 'Voltar ao início' : 'Entrar de novo'}</Button></div></div>}
        {invite.map((v, i) => <div className="offer" role="status" key={i}><p><b>Isso parece o código de uma sala</b></p><p className="offer-text">{v.clip.text.slice(0, 160)}</p><div className="row wrap"><Button size="md" onClick={() => enter(v)}>Entrar na sala</Button><Button size="md" color="secondary" onClick={() => { setInvite(l => l.filter(x => x !== v)); void send(v.clip) }}>Passar como texto</Button><Button size="md" color="tertiary" onClick={() => setInvite(l => l.filter(x => x !== v))}>Dispensar</Button></div></div>)}
        {live.failed.map((f, i) => <div className="offer" key={'f' + i} role="alert"><p><b>O streaming não abriu</b></p><p className="offer-text">{f.file.name}: {f.why}</p><div className="row">{!closed && <Button size="md" onClick={() => live.retry(f.file, true)}>Tentar de novo</Button>}<Button size="md" color="tertiary" onClick={() => live.retry(f.file, false)}>Descartar</Button></div></div>)}
        {unsentCards}
        {error && <p role="alert" className="error">{error}</p>}
        {offer && <div className="offer"><BorderBeam size={90} duration={4} colorFrom="#bda4ff" colorTo="#7f56d9" /><div className="offer-body"><p><b>Você tem algo copiado</b></p><p className="offer-text">{offer.files.length ? offer.files.map(f => f.name).join(', ') : offer.text.slice(0, 160)}</p></div><div className="row"><Button size="md" onClick={() => { const c = offer; setOffer(null); markSeen(c); take.current(c) }}>Passar</Button><Button size="md" color="tertiary" onClick={() => { markSeen(offer); setOffer(null) }}>Agora não</Button></div></div>}
        {room.isPrivate && !!room.sharedRooms?.length && <div className="shared"><h3>Salas abertas</h3><ul>{room.sharedRooms.map(r => <li key={r.code}><button type="button" className="link" onClick={() => go(r.code)}>{r.pin ? fmtPin(r.pin) : 'Sala antiga'}</button><span className="hint">{left(r.expiresAt)}</span><Button size="md" color="tertiary" onClick={() => setConfirm({ kind: 'room', code: r.code })}>Encerrar</Button></li>)}</ul></div>}
        {!items.length && !up.uploads.length && !room.streams.length && !room.incoming?.length && !closed && <div className="empty"><h3>Nada passou por aqui ainda</h3><p>Cole, solte ou escreva. Aparece nos dois aparelhos na hora.</p></div>}
        <ul className="items"><AnimatePresence initial={false}>
          {[...up.uploads].reverse().map(u => <AnimatedListItem key={u.id} born><li><UploadCard up={up} item={u} onStream={f => void live.open([f])} /></li></AnimatedListItem>)}
          {(room.incoming ?? []).filter(i => !items.some(it => it.id === i.id)).map(i => <AnimatedListItem key={i.id} born><li><ChegandoCard item={i} /></li></AnimatedListItem>)}
          {room.streams.map(s => <AnimatedListItem key={'s' + s.id} born={came.current.has(s.id)}><li><StreamCard code={code} stream={s} mine={live.ids.includes(s.id)} born={came.current.has(s.id)} onConfig={() => setConfig(s.id)} onStop={() => { live.stop(s.id); void load() }} /></li></AnimatedListItem>)}
          {items.map(it => { const slot = slots.current.get(it.id); return <AnimatedListItem key={slot || it.id} born={!!slot || came.current.has(it.id)}><li><Protege falha={<article className="item item-falha"><p className="hint">Este item não pôde ser desenhado.</p><Button size="md" color="secondary" onClick={() => setConfirm({ kind: 'item', item: it })}>Apagar</Button></article>}><ItemCard code={code} item={it} ttlMs={room.itemTtlHours * 3600e3} skew={skew} copied={copied === it.id} born={!slot && came.current.has(it.id)} onOpen={() => setViewing(it)} onCopy={t => void flash(it.id, t)} onDelete={() => setConfirm({ kind: 'item', item: it })} /></Protege></li></AnimatedListItem> })}
        </AnimatePresence></ul>
        {live.ids.length > 0 && <p className="hint">Deixe esta página aberta: o streaming sai deste aparelho.</p>}
        {up.uploads.some(u => u.status === 'paused' || u.status === 'failed') && <p className="hint">Retomar continua de onde parou. Se recarregar a página, escolha o mesmo arquivo.</p>}
        <p className="hint">Cada item some {room.itemTtlHours} h depois do envio.{room.isPrivate ? ' Saia ao usar computadores de outras pessoas.' : ' Quem tem o código ou o link pode ver, enviar e apagar.'}</p>
      </section>
    </div>
    <Viewer code={code} item={viewing && room.items.some(i => i.id === viewing.id) ? viewing : null} copied={copied === viewing?.id} onCopy={t => { if (viewing) void flash(viewing.id, t) }} onClose={() => setViewing(null)} />
    <ConectarClaude isOpen={claude} onClose={() => setClaude(false)} />
    <Composer isOpen={composing} onClose={() => setComposing(false)} onSend={sendText} onDraft={setDraft} />
    <StreamConfig stream={room.streams.find(s => s.id === config) || null} onClose={() => setConfig('')} onSave={async n => { await live.setLimit(config, n); await load() }} />
    <ModalOverlay isOpen={big.length > 0} onOpenChange={o => { if (!o) setBig([]) }} isDismissable className="overlay"><Modal className="dialog"><Dialog aria-labelledby="big-title" className="sheet-body">
      <h2 id="big-title">{big.length === 1 ? 'Este arquivo não cabe no servidor' : 'Estes arquivos não cabem no servidor'}</h2>
      <ul className="big-lista">{big.map((f, i) => <li key={i}><span>{f.name}</span><b>{fmtSize(f.size)}</b></li>)}</ul>
      <p>Agora cabem arquivos de até {fmtSize(room.maxNow)} nesta sala. Por streaming não há limite: {big.length === 1 ? 'ele fica' : 'eles ficam'} neste aparelho e {big.length === 1 ? 'passa' : 'passam'} direto quando alguém clicar em baixar. Deixe esta página aberta.</p>
      <div className="row end wrap"><Button size="lg" color="secondary" onClick={() => setBig([])}>Cancelar</Button><Button size="lg" iconLeading={Signal01} onClick={() => { const f = big; setBig([]); void live.open(f) }}>Passar por streaming</Button></div>
    </Dialog></Modal></ModalOverlay>
    <ModalOverlay isOpen={!!confirm} onOpenChange={o => { if (!o && busy !== 'confirm') setConfirm(null) }} isDismissable className="overlay"><Modal className="dialog"><Dialog aria-labelledby="confirm-title" className="sheet-body">
      <h2 id="confirm-title">{confirm?.kind === 'room' ? 'Encerrar esta sala?' : 'Apagar este item?'}</h2>
      <p>{confirm?.kind === 'room' ? 'Os arquivos dela serão apagados e o código deixa de funcionar.' : `${confirm?.kind === 'item' ? itemTitle(confirm.item, itemKind(confirm.item)) : ''} será apagado para todos.${!room.isPrivate && room.items.length === 1 && !room.streams.length && !up.uploads.length ? ' É o último item, então a sala também fecha.' : ''}`}</p>
      <div className="row end"><Button size="lg" color="secondary" onClick={() => setConfirm(null)}>Cancelar</Button><Button size="lg" color="primary-destructive" isLoading={busy === 'confirm'} onClick={() => void doConfirm()}>{confirm?.kind === 'room' ? 'Encerrar sala' : 'Apagar'}</Button></div>
    </Dialog></Modal></ModalOverlay>
  </Shell></MotionConfig>
}
