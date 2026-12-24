import { encode } from 'uqr'

/** Código QR dibujado en SVG (para inscribir el autenticador). */
export function QrCode({ text, size = 200, label }: { text: string; size?: number; label: string }) {
  const { data, size: n } = encode(text, { border: 2 })
  const rects: string[] = []
  data.forEach((fila, y) =>
    fila.forEach((on, x) => {
      if (on) rects.push(`M${x} ${y}h1v1h-1z`)
    }),
  )
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" className="rounded-control">
      <rect width={n} height={n} fill="#f0ebe6" />
      <path d={rects.join('')} fill="#151315" />
    </svg>
  )
}
