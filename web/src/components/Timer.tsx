import { useEffect, useState } from 'react'

/** Contagem regressiva circular, como o timer do celular. `skew` corrige o relógio do aparelho pelo do servidor. */
export function Timer({ end, totalMs, skew }: { end: number; totalMs: number; skew: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const rest = Math.max(0, end - now - skew), s = Math.floor(rest / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = (n: number) => String(n).padStart(2, '0')
  const left = Math.min(1, rest / totalMs)
  return <span className="timer" data-ending={rest < 3600e3 || undefined} role="img" aria-label={h ? `Some em ${h} h e ${m} min` : `Some em ${m} min`} title="Tempo até sumir">
    <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19.5" /><circle cx="22" cy="22" r="19.5" pathLength="1" strokeDasharray={`${left} 1`} /></svg>
    <b aria-hidden="true">{h ? `${h}:${two(m)}` : `${m}:${two(s % 60)}`}</b>
  </span>
}
