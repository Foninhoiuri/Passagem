import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { useEffect, useId, useRef, useState } from 'react'

const LEFT = 'M92 40H56C42.7 40 32 50.7 32 64V192C32 205.3 42.7 216 56 216H92V200H56C51.6 200 48 196.4 48 192V64C48 59.6 51.6 56 56 56H92Z'
const RIGHT = 'M164 40H200C213.3 40 224 50.7 224 64V192C224 205.3 213.3 216 200 216H164V200H200C204.4 200 208 196.4 208 192V64C208 59.6 204.4 56 200 56H164Z'
const OUT = 'M80 80H144V60L180 96L144 132V112H80Z'
const IN = 'M176 144H112V124L76 160L112 196V176H176Z'

/** Uma batida: a seta avança, volta com mola, e um brilho a atravessa por dentro. Nunca sai da moldura, então não há o que cortar. */
function useBeat(dir: 1 | -1, loop: boolean, still: boolean) {
  const t = useMotionValue(0)
  const x = useTransform(t, [0, 0.3, 0.62, 0.82, 1], [0, 15 * dir, -4 * dir, 1.5 * dir, 0])
  const shine = useTransform(t, v => dir > 0 ? -40 + v * 260 : 240 - v * 260)
  const running = useRef(false), again = useRef(false), looping = useRef(loop)
  looping.current = loop
  const beat = useRef(() => {})
  beat.current = () => {
    if (still) return
    if (running.current) { again.current = true; return }
    running.current = true
    void animate(t, [0, 1], { duration: 0.85, ease: 'easeInOut' }).then(() => {
      t.set(0); running.current = false
      if (again.current || looping.current) { again.current = false; beat.current() }
    })
  }
  useEffect(() => { if (loop) beat.current() }, [loop])
  useEffect(() => () => t.stop(), [t])
  return { x, shine, beat }
}

type Props = { linked?: boolean; progress?: number | null; arrived?: number; sent?: number; waiting?: boolean; dropping?: boolean; fixed?: boolean }
/** A marca trabalhando. Estados e dados em marca/IDENTIDADE.md. `fixed`: a pequena, do cabeçalho. */
export function Portal({ linked = false, progress = null, arrived = 0, sent = 0, waiting = false, dropping = false, fixed = false }: Props) {
  const still = !!useReducedMotion(), id = useId()
  const out = useBeat(1, waiting, still), back = useBeat(-1, waiting, still)
  const { beat: beatOut } = out, { beat: beatBack } = back
  const [lit, setLit] = useState(false)
  useEffect(() => { if (sent) beatOut.current() }, [sent, beatOut])
  useEffect(() => {
    if (!arrived) return
    beatBack.current(); setLit(true)
    const t = setTimeout(() => setLit(false), 2000)
    return () => clearTimeout(t)
  }, [arrived, beatBack])
  // Nível do envio: sobe suave e, quando acaba, completa a seta em vez de saltar.
  const level = useMotionValue(130)
  useEffect(() => {
    if (progress !== null && level.get() > 120) level.set(-12)
    const c = animate(level, progress === null ? 130 : -12 + progress * 1.3, { duration: still ? 0 : 0.4, ease: 'linear' })
    return () => c.stop()
  }, [progress, level, still])
  const edge = useTransform(level, v => 68 + v), end = useTransform(level, v => 80 + v)
  // Hover: abre, cresce um pouco e as setas batem. Vale na área inteira em volta do símbolo; teclado também.
  const svg = useRef<SVGSVGElement>(null)
  const [touched, setTouched] = useState(false)
  useEffect(() => {
    const area = svg.current?.closest<HTMLElement>('.brand, .stage-portal, .home-portal')
    if (!area || still) return
    const scale = (v: number) => svg.current?.style.setProperty('--ps', String(v))
    const both = () => { beatOut.current(); beatBack.current() }
    const enter = (e: Event) => { if ((e as PointerEvent).pointerType === 'touch') return; setTouched(true); scale(1.05); both() }
    const leave = () => { setTouched(false); scale(1) }
    const down = () => { scale(0.92); both() }
    const up = () => scale(1)
    const on = [['pointerenter', enter], ['focusin', enter], ['pointerleave', leave], ['focusout', leave], ['pointerdown', down], ['pointerup', up], ['pointercancel', up]] as const
    on.forEach(([n, f]) => area.addEventListener(n, f))
    return () => on.forEach(([n, f]) => area.removeEventListener(n, f))
  }, [still, beatOut, beatBack])
  const gap = (dropping ? 22 : linked ? 10 : 0) + (touched ? 4 : 0)
  const spring = still ? { duration: 0 } : { type: 'spring' as const, stiffness: 140, damping: 20 }
  const ref = (n: string) => `url(#${id}${n})`, vidro = ref('vidro'), aceso = ref('aceso'), o = fixed ? 1 : 0
  return <svg ref={svg} className="portal" viewBox="0 0 256 256" aria-hidden="true">
    <defs>
      {/* Vidro: luz em cima, corpo translúcido, reflexo embaixo. O pequeno do cabeçalho fica mais cheio para ler bem. */}
      <linearGradient id={id + 'vidro'} gradientUnits="userSpaceOnUse" x1="60" y1="30" x2="190" y2="226"><stop offset="0" stopColor="#f5f2ff" stopOpacity={o || 0.92} /><stop offset=".38" stopColor="#bda4ff" stopOpacity={o || 0.62} /><stop offset=".72" stopColor="#7f56d9" stopOpacity={o || 0.5} /><stop offset="1" stopColor="#d9c9ff" stopOpacity={o || 0.8} /></linearGradient>
      <linearGradient id={id + 'aceso'} gradientUnits="userSpaceOnUse" x1="60" y1="30" x2="190" y2="226"><stop offset="0" stopColor="#e8fff7" stopOpacity=".95" /><stop offset=".5" stopColor="#5ef2c0" stopOpacity=".72" /><stop offset="1" stopColor="#b4ffe4" stopOpacity=".85" /></linearGradient>
      <linearGradient id={id + 'luz'}><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".9" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      <motion.linearGradient id={id + 'nivel'} gradientUnits="userSpaceOnUse" x1={edge} x2={end} y1="0" y2="0"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></motion.linearGradient>
      <mask id={id + 'cheio'} maskUnits="userSpaceOnUse" x="70" y="50" width="120" height="92"><rect x="70" y="50" width="120" height="92" fill={ref('nivel')} /></mask>
      <clipPath id={id + 'ida'}><path d={OUT} /></clipPath><clipPath id={id + 'volta'}><path d={IN} /></clipPath>
    </defs>
    <motion.path d={LEFT} fill={vidro} className="portal-tela" initial={false} animate={{ x: -gap }} transition={spring} />
    <motion.path d={RIGHT} fill={linked ? aceso : vidro} className="portal-tela" data-linked={linked || undefined} initial={false} animate={{ x: gap }} transition={spring} />
    <motion.g style={{ x: out.x }}>
      <path d={OUT} className="portal-trilho" data-on={progress !== null || undefined} />
      <path d={OUT} fill={vidro} className="portal-seta" mask={ref('cheio')} />
      <g clipPath={ref('ida')}><motion.rect x={out.shine} y="40" width="56" height="110" fill={ref('luz')} /></g>
    </motion.g>
    <motion.g style={{ x: back.x }}>
      <path d={IN} fill={lit ? aceso : vidro} className="portal-seta" data-arrived={lit || undefined} />
      <g clipPath={ref('volta')}><motion.rect x={back.shine} y="110" width="56" height="100" fill={ref('luz')} /></g>
    </motion.g>
  </svg>
}
