/** O check que se desenha. Um só para código certo e envio concluído: geometria própria, centrado no quadro. */
export function Certo({ className = '' }: { className?: string }) {
  return <svg className={`certo ${className}`} viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.6 10 17.1 18.5 7.4" pathLength="1" /></svg>
}
