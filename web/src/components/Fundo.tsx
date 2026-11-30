import { useEffect, useState } from 'react'
import NeonGlyphs from '@/components/acervo/NeonGlyphs'

const CORES = ['#7f56d9', '#bda4ff', '#f5f2ff', '#9b7bea', '#5b3bb0']
const CARACTERES = '0123456789ABCDEF[]<>{}#*+=/'
const toque = matchMedia('(hover: none)').matches

/** Campo de glifos atrás de tudo. Cliques e envios soltam ondas; durante um envio a corrente acelera. No celular roda mais leve. */
export function Fundo() {
  const [energia, setEnergia] = useState(false)
  useEffect(() => {
    const on = (e: Event) => setEnergia((e as CustomEvent<boolean>).detail)
    window.addEventListener('passagem-energia', on)
    return () => window.removeEventListener('passagem-energia', on)
  }, [])
  return <NeonGlyphs className="fundo" aria-hidden="true" colors={CORES} characters={CARACTERES} fontFamily='ui-monospace, Consolas, monospace'
    cellSize={toque ? 26 : 30} depth={toque ? 6 : 10} tilt={25} perspective={72} sway={0.75} density={0.08} trails={0.5} glow={0.75} fade={0.45} aberration={0.25} flicker={0.35}
    speed={energia ? 1.6 : 0.15} scramble={energia ? 2.5 : 0.5} brightness={energia ? 1.5 : 1} opacity={0.5} dpr={1} />
}
