const canal = (hex: string, i: number) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** Luminancia relativa WCAG de un color #rrggbb. */
export function luminancia(hex: string): number {
  const h = hex.replace('#', '')
  return 0.2126 * canal(h, 0) + 0.7152 * canal(h, 2) + 0.0722 * canal(h, 4)
}

export function contraste(a: string, b: string): number {
  const la = luminancia(a)
  const lb = luminancia(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** Color opaco que resulta de poner `tono` con opacidad `alfa` sobre `fondo`. */
export function mezclar(fondo: string, tono: string, alfa: number): string {
  const f = fondo.replace('#', '')
  const t = tono.replace('#', '')
  const mezcla = (i: number) =>
    Math.round(parseInt(f.slice(i, i + 2), 16) * (1 - alfa) + parseInt(t.slice(i, i + 2), 16) * alfa)
      .toString(16)
      .padStart(2, '0')
  return `#${mezcla(0)}${mezcla(2)}${mezcla(4)}`
}
