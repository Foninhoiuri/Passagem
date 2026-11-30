import { useEffect, useRef, useState } from 'react'

/** Soltar arquivos em qualquer ponto da janela. */
export function useDropping(onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false)
  const cb = useRef(onFiles); cb.current = onFiles
  useEffect(() => {
    let depth = 0
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (has(e)) { depth++; setOver(true) } }
    const leave = (e: DragEvent) => { if (has(e) && --depth <= 0) { depth = 0; setOver(false) } }
    const move = (e: DragEvent) => { if (has(e)) e.preventDefault() }
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth = 0; setOver(false); const f = Array.from(e.dataTransfer!.files); if (f.length) cb.current(f) }
    const on = [['dragenter', enter], ['dragleave', leave], ['dragover', move], ['drop', drop]] as const
    on.forEach(([n, f]) => window.addEventListener(n, f))
    return () => on.forEach(([n, f]) => window.removeEventListener(n, f))
  }, [])
  return over
}
