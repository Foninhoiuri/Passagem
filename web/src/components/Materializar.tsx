import { useEffect, useRef, type RefObject } from 'react'
import { onda } from '@/utils/magia'

const COLS = 18, ROWS = 11, CHARS = '0123456789ABCDEF[]<>{}#*+=/'
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Véu de glifos sobre a miniatura: cada casa só se abre quando a porcentagem real chega nela. O desenho alcança o valor aos poucos, então envio rápido também se vê. */
export function Materializar({ progress, frozen }: { progress: number; frozen: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const goal = useRef(progress), hold = useRef(frozen)
  goal.current = progress; hold.current = frozen
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    // Ordem de abertura: sobe de baixo para cima, com sorteio para não virar uma barra.
    const cells = Array.from({ length: COLS * ROWS }, (_, i) => ({ x: i % COLS, y: Math.floor(i / COLS), at: ((ROWS - 1 - Math.floor(i / COLS)) / ROWS) * 62 + Math.random() * 36, char: Math.floor(Math.random() * CHARS.length), open: 0 }))
    let shown = still() ? goal.current : 0, raf = 0, last = 0
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      if (now - last < 33) return
      const dt = Math.min(0.1, (now - last) / 1000); last = now
      shown += Math.max(-100, Math.min(Math.abs(goal.current - shown), 130 * dt, Math.max(8, Math.abs(goal.current - shown) * 5) * dt)) * Math.sign(goal.current - shown)
      const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio, 2)
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr) }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h)
      const cw = w / COLS, ch = h / ROWS
      ctx.font = `600 ${Math.max(7, ch * 0.62)}px ui-monospace, Consolas, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      for (const c of cells) {
        const near = c.at - shown
        if (near <= 0) c.open = Math.min(1, c.open + dt * 3.2)
        if (c.open >= 1) continue
        const x = c.x * cw, y = c.y * ch
        if (c.open > 0) {
          // Abrindo: clarão que encolhe.
          const k = 1 - c.open; ctx.fillStyle = `rgba(233, 222, 255, ${k * 0.85})`
          ctx.fillRect(x + cw * (1 - k) / 2, y + ch * (1 - k) / 2, cw * k, ch * k); continue
        }
        ctx.fillStyle = 'rgba(19, 15, 34, .94)'; ctx.fillRect(x, y, cw + 0.6, ch + 0.6)
        // Quem está perto da frente de abertura esquenta e troca de caractere mais rápido.
        const heat = Math.max(0, 1 - near / 26)
        if (!still() && !hold.current && Math.random() < 0.02 + heat * 0.45) c.char = Math.floor(Math.random() * CHARS.length)
        ctx.fillStyle = heat > 0.75 ? `rgba(245, 242, 255, ${heat})` : `rgba(${140 + heat * 70}, ${100 + heat * 80}, 235, ${hold.current ? 0.22 : 0.2 + heat * 0.75})`
        ctx.fillText(CHARS[c.char], x + cw / 2, y + ch / 2)
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} className="materializar" aria-hidden="true" />
}

/** O cartão sai do portal em arco, gira e assenta no lugar. Uma vez, ao nascer. */
export function useVoo(ref: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const el = ref.current, portal = document.querySelector('.stage-portal .portal')
    if (!on || !el || !portal || still()) return
    const a = portal.getBoundingClientRect(), b = el.getBoundingClientRect()
    const dx = a.left + a.width / 2 - b.left - b.width / 2, dy = a.top + a.height / 2 - b.top - b.height / 2
    // Cartão fora da tela (lista rolada) só aparece: voo longo atravessaria tudo.
    if (Math.abs(dy) > innerHeight * 1.4) return
    const lift = Math.min(140, 50 + Math.abs(dx) * 0.14), side = dx < 0 ? -1 : 1
    el.style.zIndex = '6'; el.style.position = 'relative'
    onda()
    const run = el.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(.06) rotate(${side * 24}deg)`, opacity: 0, filter: 'brightness(2.6) blur(5px)', easing: 'cubic-bezier(.3,0,.35,1)' },
      { transform: `translate(${dx * 0.86}px, ${dy * 0.86 - lift * 0.5}px) scale(.2) rotate(${side * 18}deg)`, opacity: 1, filter: 'brightness(2.2) blur(2px)', offset: 0.18, easing: 'cubic-bezier(.35,0,.3,1)' },
      { transform: `translate(${dx * 0.32}px, ${dy * 0.32 - lift}px) scale(.7) rotate(${side * 6}deg)`, opacity: 1, filter: 'brightness(1.4) blur(0)', offset: 0.6, easing: 'cubic-bezier(.3,.2,.2,1)' },
      { transform: 'translate(0, 4px) scale(1.035) rotate(0)', opacity: 1, filter: 'none', offset: 0.84, easing: 'ease-in-out' },
      { transform: 'none', opacity: 1, filter: 'none' },
    ], { duration: 820 })
    const end = () => { el.style.zIndex = ''; el.style.position = '' }
    run.onfinish = end; run.oncancel = end
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}

/** O cartão se desfaz em glifos que o portal puxa de volta. Só visual: o item já saiu da sala. */
export function desintegrar(box: HTMLElement | null) {
  const card = box?.querySelector<HTMLElement>('.item')
  if (!card || still()) return
  const r = card.getBoundingClientRect()
  if (r.bottom < 0 || r.top > innerHeight || !r.width) return
  const portal = document.querySelector('.stage-portal .portal')?.getBoundingClientRect()
  const tx = portal ? portal.left + portal.width / 2 : r.left, ty = portal ? portal.top + portal.height / 2 : -40
  const canvas = document.createElement('canvas'), dpr = Math.min(devicePixelRatio, 2)
  canvas.className = 'desintegrar'; canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  document.body.append(canvas)
  const step = r.width > 300 ? 15 : 12, parts: { x: number; y: number; at: number; c: string; vx: number; vy: number; s: number; w: boolean }[] = []
  for (let y = step / 2; y < r.height; y += step) for (let x = step / 2; x < r.width; x += step) parts.push({ x: r.left + x, y: r.top + y, at: (x / r.width) * 0.34 + Math.random() * 0.12, c: CHARS[Math.floor(Math.random() * CHARS.length)], vx: 20 + Math.random() * 90, vy: -40 - Math.random() * 120, s: step * (0.6 + Math.random() * 0.4), w: Math.random() < 0.25 })
  // O cartão some na mesma frente em que os glifos nascem.
  card.animate([{ maskImage: 'linear-gradient(100deg, transparent -25%, #000 0%)' }, { maskImage: 'linear-gradient(100deg, transparent 100%, #000 125%)' }], { duration: 480, easing: 'linear', fill: 'forwards' })
  const t0 = performance.now()
  const draw = (now: number) => {
    const t = (now - t0) / 1000
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    for (const p of parts) {
      const a = t - p.at
      if (a < 0 || a > 0.85) continue
      const k = a / 0.85, pull = k * k * k, x = p.x + p.vx * a, y = p.y + p.vy * a + 60 * a * a
      ctx.font = `600 ${p.s * (1 - pull * 0.7)}px ui-monospace, Consolas, monospace`
      ctx.fillStyle = p.w ? `rgba(245,242,255,${1 - k})` : `rgba(${189 - k * 62},${164 - k * 78},${255 - k * 38},${1 - pull})`
      ctx.fillText(p.c, x + (tx - x) * pull, y + (ty - y) * pull)
    }
    if (t < 1.35) requestAnimationFrame(draw); else canvas.remove()
  }
  requestAnimationFrame(draw)
  setTimeout(() => onda(), 900)
}
