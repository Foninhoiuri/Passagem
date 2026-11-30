import { encode } from 'uqr'

export function Qr({ value }: { value: string }) {
  const { data, size } = encode(value, { ecc: 'M', border: 2 })
  const d = data.flatMap((row, y) => row.map((on, x) => on ? `M${x} ${y}h1v1h-1z` : '')).join('')
  return <svg className="qr" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label="QR code para entrar nesta sala"><path d={d} fill="#0d0b16" /></svg>
}
