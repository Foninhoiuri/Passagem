import { animate, motion, useMotionValue, useReducedMotion, type MotionValue } from 'motion/react'
import { useEffect, useId, useRef, useState } from 'react'

const LEFT = 'M92 40H56C42.7 40 32 50.7 32 64V192C32 205.3 42.7 216 56 216H92V200H56C51.6 200 48 196.4 48 192V64C48 59.6 51.6 56 56 56H92Z'
const RIGHT = 'M164 40H200C213.3 40 224 50.7 224 64V192C224 205.3 213.3 216 200 216H164V200H200C204.4 200 208 196.4 208 192V64C208 59.6 204.4 56 200 56H164Z'
const OUT = 'M80 80H144V60L180 96L144 132V112H80Z'
const IN = 'M176 144H112V124L76 160L112 196V176H176Z'
const LAP = 160 // distância entre a seta e a cópia que entra atrás dela: o fim da volta é igual ao começo

/** Esteira: sempre completa a volta em curso. Pedidos durante uma volta viram no máximo mais uma. */
function useLap(x: MotionValue<number>, loop: boolean, still: boolean) {
  const running = useRef(false), again = useRef(false), looping = useRef(loop)
  looping.current = loop
  const lap = useRef(() => {})
  lap.current = () => {
    if (still) return
    if (running.current) { again.current = true; return }
    running.current = true
    void animate(x, [0, LAP], { duration: 0.8, ease: [0.65, 0, 0.35, 1] }).then(() => {
      x.set(0); running.current = false
      if (again.current || looping.current) { again.current = false; lap.current() }
    })
  }
  useEffect(() => { if (loop) lap.current() }, [loop])
  useEffect(() => () => x.stop(), [x])
  return lap
}

/** A marca trabalhando. Estados e dados em marca/IDENTIDADE.md. `fixed`: só o desenho, no cabeçalho. */
export function Portal({ linked = false, progress = null, arrived = 0, sent = 0, waiting = false, dropping = false, fixed = false }: { linked?: boolean; progress?: number | null; arrived?: number; sent?: number; waiting?: boolean; dropping?: boolean; fixed?: boolean }) {
  const still = !!useReducedMotion(), id = useId()
  const out = useMotionValue(0), back = useMotionValue(0)
  const lapOut = useLap(out, waiting, still), lapBack = useLap(back, waiting, still)
  const [lit, setLit] = useState(false)
  useEffect(() => { if (sent) lapOut.current() }, [sent, lapOut])
  useEffect(() => {
    if (!arrived) return
    lapBack.current(); setLit(true)
    const t = setTimeout(() => setLit(false), 2000)
    return () => clearTimeout(t)
  }, [arrived, lapBack])
  // Hover: abre, cresce um pouco e as setas dão uma volta. Vale na área inteira em volta do símbolo; teclado também.
  const svg = useRef<SVGSVGElement>(null)
  const [touched, setTouched] = useState(false)
  useEffect(() => {
    const area = svg.current?.closest<HTMLElement>('.brand, .stage-portal, .home-portal')
    if (!area || still) return
    const scale = (v: number) => svg.current?.style.setProperty('--ps', String(v))
    const spin = () => { lapOut.current(); lapBack.current() }
    const enter = (e: Event) => { if ((e as PointerEvent).pointerType === 'touch') return; setTouched(true); scale(1.05); spin() }
    const leave = () => { setTouched(false); scale(1) }
    const down = () => { scale(0.92); spin() }
    const up = () => scale(1)
    const on = [['pointerenter', enter], ['focusin', enter], ['pointerleave', leave], ['focusout', leave], ['pointerdown', down], ['pointerup', up], ['pointercancel', up]] as const
    on.forEach(([n, f]) => area.addEventListener(n, f))
    return () => on.forEach(([n, f]) => area.removeEventListener(n, f))
  }, [still, lapOut, lapBack])
  const gap = dropping ? 22 : (linked ? 10 : 0) + (touched ? 4 : 0)
  const spring = still ? { duration: 0 } : { type: 'spring' as const, stiffness: 140, damping: 20 }
  const vidro = `url(#${id}vidro)`, aceso = `url(#${id}aceso)`
  return <svg ref={svg} className="portal" data-fixed={fixed || undefined} viewBox="0 0 256 256" aria-hidden="true">
    <defs>
      {/* Vidro: luz em cima, corpo translúcido, reflexo embaixo. O pequeno do cabeçalho fica mais cheio para ler bem. */}
      <linearGradient id={id + 'vidro'} gradientUnits="userSpaceOnUse" x1="60" y1="30" x2="190" y2="226"><stop offset="0" stopColor="#f5f2ff" stopOpacity={fixed ? 1 : 0.92} /><stop offset=".38" stopColor="#bda4ff" stopOpacity={fixed ? 1 : 0.62} /><stop offset=".72" stopColor="#7f56d9" stopOpacity={fixed ? 1 : 0.5} /><stop offset="1" stopColor="#d9c9ff" stopOpacity={fixed ? 1 : 0.8} /></linearGradient>
      <linearGradient id={id + 'aceso'} gradientUnits="userSpaceOnUse" x1="60" y1="30" x2="190" y2="226"><stop offset="0" stopColor="#e8fff7" stopOpacity=".95" /><stop offset=".5" stopColor="#5ef2c0" stopOpacity=".72" /><stop offset="1" stopColor="#b4ffe4" stopOpacity=".85" /></linearGradient>
      <linearGradient id={id + 'borda'}><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".14" stopColor="#fff" /><stop offset=".86" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient><mask id={id + 'janela'} maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256"><rect x={52 - gap} y="40" width={152 + 2 * gap} height="176" fill={`url(#${id}borda)`} /></mask><clipPath id={id + 'nivel'}><rect x="80" y="56" height="80" width={progress ?? 100} /></clipPath></defs>
    <motion.path d={LEFT} fill={vidro} className="portal-tela" initial={false} animate={{ x: -gap }} transition={spring} />
    <motion.path d={RIGHT} fill={linked ? aceso : vidro} className="portal-tela" data-linked={linked || undefined} initial={false} animate={{ x: gap }} transition={spring} />
    <g mask={`url(#${id}janela)`}>
      {progress !== null ? <><path d={OUT} className="portal-trilho" /><path d={OUT} fill={vidro} className="portal-seta" clipPath={`url(#${id}nivel)`} /></>
        : <motion.g style={{ x: out }}><path d={OUT} fill={vidro} className="portal-seta" /><g transform={`translate(${-LAP} 0)`}><path d={OUT} fill={vidro} className="portal-seta" /></g></motion.g>}
      <Back x={back} lit={lit} fill={lit ? aceso : vidro} />
    </g>
  </svg>
}

function Back({ x, lit, fill }: { x: MotionValue<number>; lit: boolean; fill: string }) {
  const ref = useRef<SVGGElement>(null)
  // Mesma esteira, no sentido contrário.
  useEffect(() => x.on('change', v => ref.current?.setAttribute('transform', `translate(${-v} 0)`)), [x])
  return <g ref={ref}><path d={IN} fill={fill} className="portal-seta" data-arrived={lit || undefined} /><g transform={`translate(${LAP} 0)`}><path d={IN} fill={fill} className="portal-seta" data-arrived={lit || undefined} /></g></g>
}
