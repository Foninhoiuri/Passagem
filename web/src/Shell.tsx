import type { ReactNode } from 'react'
import { Portal } from '@/components/Portal'
import { PwaInstall } from '@/components/PwaInstall'

export function Shell({ children, go, aside }: { children: ReactNode; go: (c: string) => void; aside?: ReactNode }) {
  return <div className="shell">
    {/* Véu atrás do conteúdo: o fundo vivo fica nítido em volta do símbolo e se desfaz onde há texto. */}
    <div className="veu veu-lado" />
    <div className="veu veu-baixo" />
    <div className="veu veu-topo" />
    <header className="top"><a href="/" className="brand" onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); go('') }}><Portal fixed /><h1>Passagem</h1></a>{aside}</header>
    <main>{children}</main>
    <footer><PwaInstall /></footer>
  </div>
}
