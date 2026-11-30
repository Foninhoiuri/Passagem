import type { ReactNode } from 'react'
import { Portal } from '@/components/Portal'
import GradualBlur from '@/components/acervo/GradualBlur'
import { PwaInstall } from '@/components/PwaInstall'

const VEU = 'rgb(13 11 22 / .82)'

export function Shell({ children, go, aside }: { children: ReactNode; go: (c: string) => void; aside?: ReactNode }) {
  return <div className="shell">
    {/* Véu atrás do conteúdo: o fundo vivo fica nítido em volta do símbolo e se desfaz onde há texto. */}
    <div className="veu veu-lado"><GradualBlur position="right" height="100%" strength={1.1} layers={5} curve="bezier" tint={VEU} zIndex={0} /></div>
    <div className="veu veu-baixo"><GradualBlur position="bottom" height="100%" strength={0.8} layers={3} curve="ease-out" tint={VEU} zIndex={0} /></div>
    <div className="veu veu-topo"><GradualBlur position="top" height="100%" strength={0.8} layers={3} tint={VEU} zIndex={0} /></div>
    <header className="top"><a href="/" className="brand" onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); go('') }}><Portal fixed /><h1>Passagem</h1></a>{aside}</header>
    <main>{children}</main>
    <footer><PwaInstall /></footer>
  </div>
}
