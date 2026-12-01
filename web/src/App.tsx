import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus } from '@untitledui/icons'
import { Button } from '@/components/base/buttons/button'
import { Input } from '@/components/base/input/input'
import { CodeInput, type CodeState } from '@/components/CodeInput'
import { Portal } from '@/components/Portal'
import { RoomView } from '@/Room'
import { Shell } from '@/Shell'
import { api, ApiError, setCsrf } from '@/utils/api'
import { clipFromPaste, markSeen, peekClipboard, readClipboard, roomCode, type Clip } from '@/utils/clipboard'
import { useDropping } from '@/utils/drop'
import { canLeave, guardLeave } from '@/utils/leave'
import { energia, onda } from '@/utils/magia'
import './App.css'

type Go = (c: string, clips?: Clip[]) => boolean
const pathCode = () => location.pathname.slice(1).split('/')[0] // '' = início, '1' = sala privada, 6 números = entrada
const message = (e: unknown) => e instanceof ApiError ? e.message : 'Sem conexão. Tente novamente.'

function Login({ onLogin, go }: { onLogin: () => void; go: Go }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [retryAt, setRetryAt] = useState(0)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000))
  const enter = async () => {
    if (busy || !pin || remaining) return
    setBusy(true); setError('')
    try { const j = await api('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) }); setCsrf(j.csrfToken); setPin(''); onLogin() }
    catch (e) { setError(message(e)); if (e instanceof ApiError && e.retryAfter) setRetryAt(Date.now() + e.retryAfter * 1000) } finally { setBusy(false) }
  }
  return <Shell go={go}><div className="home"><div className="home-portal"><Portal waiting={busy} /></div><form className="home-panel" onSubmit={e => { e.preventDefault(); void enter() }}>
    <h2>Sua sala privada</h2><p>Só entra com a senha. Fica sempre no mesmo lugar.</p>
    <Input label="Senha" type="password" autoComplete="current-password" value={pin} onChange={setPin} isInvalid={!!error} hint={error} />
    {remaining > 0 && <p role="status">Tente de novo em {Math.ceil(remaining / 60)} min.</p>}
    <Button type="submit" size="xl" isLoading={busy} isDisabled={!pin || remaining > 0}>Entrar</Button>
  </form></div></Shell>
}

// O último código testado nesta aba: copiado na área de transferência, não é testado de novo a cada volta ao início.
const tested = {
  get: () => { try { return sessionStorage.getItem('passagem-testado') } catch { return null } },
  set: (c: string) => { try { sessionStorage.setItem('passagem-testado', c) } catch { /* Sem armazenamento, só testa de novo. */ } },
}

function Landing({ go, joinPin, given }: { go: Go; joinPin: string; given: Clip[] }) {
  const [pin, setPin] = useState(joinPin)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // O que foi colado ou solto aqui e ainda não tem sala. A lista só esvazia indo para uma sala ou sendo descartada.
  const [held, setHeldState] = useState<Clip[]>([])
  const heldRef = useRef<Clip[]>([])
  const setHeld = useCallback((l: Clip[]) => { heldRef.current = l; setHeldState(l); guardLeave(l.length ? () => heldRef.current.length > 0 : null) }, [])
  useEffect(() => () => guardLeave(null), [])
  const [codeState, setCodeState] = useState<CodeState>('')
  const field = useRef<HTMLInputElement>(null)
  const working = useRef(false)
  const refocus = useRef(false)
  useEffect(() => { if (!busy && refocus.current) { refocus.current = false; field.current?.focus() } }, [busy])
  const run = useCallback(async (job: () => Promise<void>) => {
    if (working.current) return
    working.current = true; setBusy(true); setError(''); energia(true); onda()
    try { await job() } catch (e) { setError(message(e)) } finally { working.current = false; setBusy(false); energia(false) }
  }, [])
  const create = useCallback((clip?: Clip) => {
    // Ocupado ou sem sala: o conteúdo fica guardado na tela em vez de sumir.
    if (clip) setHeld([...heldRef.current, clip])
    if (working.current) return
    return run(async () => { const { code } = await api('/api/rooms', { method: 'POST' }); const all = heldRef.current; heldRef.current = []; guardLeave(null); go(code, all) })
  }, [run, go, setHeld])
  // Colou 6 números que não são sala (um código de banco, por exemplo)? O texto fica à mão para virar item.
  const join = useCallback((code: string, clip?: Clip) => run(async () => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const pause = (ms: number) => new Promise(r => setTimeout(r, calm ? 0 : ms))
    setCodeState('testando'); tested.set(code)
    const before = heldRef.current.length
    try {
      const room = (await api('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })).code
      setCodeState('certo'); onda(field.current?.closest('.code-box')); await pause(900)
      // O que entrou durante a conferência vai junto. O que já estava guardado antes, não: pode não ser para esta sala.
      const added = heldRef.current.slice(before)
      setHeld(heldRef.current.slice(0, before))
      if (!go(room, added)) { setHeld([...heldRef.current, ...added]); setPin('') }
      setCodeState('')
    } catch (e) {
      setCodeState('errado'); await pause(750); setCodeState(''); setPin(''); refocus.current = matchMedia('(hover: hover)').matches; if (clip) setHeld([...heldRef.current, clip]); throw e
    }
  }), [run, go, setHeld])
  const first = useRef(joinPin)
  useEffect(() => { if (first.current) { const c = first.current; first.current = ''; void join(c, given[0]) } }, [join])
  const receive = useCallback((clip: Clip) => {
    if (!clip.files.length && !clip.text.trim()) return setError('Não há nada copiado.')
    // Enquanto uma sala é criada ou aberta, guarda; nada se perde.
    if (working.current) return setHeld([...heldRef.current, clip])
    const c = clip.files.length ? '' : roomCode(clip.text, location.host)
    if (/^\d{6}$/.test(c)) { setPin(c); void join(c, clip) } else if (c) go(c)
    else void create(clip)
  }, [create, join, go, setHeld])
  useEffect(() => {
    // O campo do código segura o foco no PC; o que não é código vira uma sala já com o conteúdo dentro.
    const paste = (e: ClipboardEvent) => { e.preventDefault(); e.stopPropagation(); const clip = clipFromPaste(e); markSeen(clip); receive(clip) }
    window.addEventListener('paste', paste, true)
    return () => window.removeEventListener('paste', paste, true)
  }, [receive])
  // Código já copiado? Testa sozinho, uma vez por conteúdo, e só se a pessoa ainda não digitou nada. Não achou: fica quieto.
  const typed = useRef(false); typed.current = pin !== '' || held.length > 0
  useEffect(() => {
    let on = true, reading = false
    const peek = () => {
      if (reading || typed.current || working.current) return
      reading = true
      void peekClipboard().then(async clip => {
        reading = false
        const c = clip && !clip.files.length ? roomCode(clip.text, location.host) : ''
        if (!on || !clip || !c || typed.current || working.current) return
        markSeen(clip)
        if (tested.get() === c) return
        tested.set(c)
        if (!/^\d{6}$/.test(c)) return void go(c)
        setPin(c); await join(c); if (on) setError('')
      })
    }
    peek(); const t = setInterval(peek, 1500); window.addEventListener('focus', peek)
    return () => { on = false; clearInterval(t); window.removeEventListener('focus', peek) }
  }, [go, join])
  const dropping = useDropping(files => receive({ files, text: '' }))
  const pasteNow = async () => {
    let clip: Clip
    try { clip = await readClipboard() } catch { setError('O navegador não liberou a área de transferência. Crie a sala e toque em Escrever.'); return }
    markSeen(clip); receive(clip)
  }
  return <Shell go={go}><div className="home">
    <div className="home-portal"><Portal waiting={busy} dropping={dropping} /></div>
    <div className="home-panel">
      <h2>{dropping ? 'Solte para passar' : 'De uma tela para a outra.'}</h2>
      <p className="home-linha">Textos, fotos e arquivos entre aparelhos, na hora e sem conta.</p>
      <p>Digite o código que aparece no outro aparelho:</p>
      <CodeInput ref={field} state={codeState} value={pin} onChange={v => { setPin(v); if (v) setError('') }} onComplete={c => void join(c)} disabled={busy} invalid={!!error} autoFocus={matchMedia('(hover: hover)').matches} />
      <p id="join-error" role="alert" className="error">{error}</p>
      {held.length > 0 && !busy && <div className="offer"><p><b>Ainda não foi enviado</b></p><p className="offer-text">{held.flatMap(c => c.files.length ? c.files.map(f => f.name) : c.text.slice(0, 160)).join('\n')}</p><div className="row"><Button size="md" onClick={() => void create()}>Criar sala com isso</Button><Button size="md" color="tertiary" onClick={() => setHeld([])}>Descartar</Button></div></div>}
      <div className="home-actions"><Button size="xl" iconLeading={Plus} isLoading={busy && !codeState} isDisabled={!!codeState} onClick={() => void create()}>Criar sala</Button><Button size="xl" color="secondary" isDisabled={busy} onClick={() => void pasteNow()}>Colar e passar</Button></div>
      <p className="hint">Cada item some em 24 h. Arquivos enormes vão por streaming.</p>
      <a href="/1" className="link" onClick={e => { e.preventDefault(); go('1') }}>Minha sala privada</a>
    </div>
  </div></Shell>
}

function safariNeedsInstallation() {
  const ua = navigator.userAgent
  const safari = /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|Edg\/|OPiOS|OPR\/|Android/.test(ua)
  const standalone = matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  return pathCode() === '' && safari && !standalone
}

export default function App() {
  const [view, setView] = useState<{ code: string; clips: Clip[] }>(() => ({ code: pathCode(), clips: [] }))
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [install, setInstall] = useState(safariNeedsInstallation)
  const go = useCallback<Go>((code, clips) => { if (!canLeave()) return false; history[/^\d{6}$/.test(pathCode()) ? 'replaceState' : 'pushState'](null, '', '/' + code); scrollTo(0, 0); setView({ code, clips: clips || [] }); return true }, [])
  const shown = useRef(view.code); shown.current = view.code
  const locked = useCallback(() => setAdmin(false), [])
  useEffect(() => {
    const pop = () => { if (!canLeave()) { history.pushState(null, '', '/' + shown.current); return } setView({ code: pathCode(), clips: [] }) }
    addEventListener('popstate', pop)
    api('/api/session').then(j => { setCsrf(j.csrfToken); setAdmin(j.isAdmin) }).catch(() => setAdmin(false))
    return () => removeEventListener('popstate', pop)
  }, [])
  if (install) {
    const mobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    return <Shell go={go}><div className="home"><div className="home-portal"><Portal /></div><div className="home-panel"><h2>Instalar o Passagem</h2>
      <p>{mobile ? 'No Safari, toque em Compartilhar e em Adicionar à Tela de Início. Mantenha “Abrir como app web” ativado.' : 'No Safari, abra o menu Arquivo e escolha Adicionar ao Dock.'}</p>
      <Button size="xl" onClick={() => setInstall(false)}>Continuar no navegador</Button></div></div></Shell>
  }
  if (admin === null) return <Shell go={go}><div className="center"><Portal waiting /><p role="status">Abrindo…</p></div></Shell>
  if (view.code === '' || /^\d{6}$/.test(view.code)) return <Landing key={view.code} go={go} joinPin={view.code} given={view.clips} />
  if (view.code === '1' && !admin) return <Login go={go} onLogin={() => setAdmin(true)} />
  return <RoomView key={view.code} code={view.code} go={go} initial={view.clips} onLogout={locked} />
}
