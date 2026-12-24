/** Tono (0–360), saturación y brillo (0–1): el modelo del selector, como el de Photoshop. */
export type Hsv = { h: number; s: number; v: number }

export const HEX = /^#[0-9a-fA-F]{6}$/

export function hsvAHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
  }
  return `#${[f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`
}

export function hexAHsv(hex: string): Hsv {
  const n = HEX.test(hex) ? hex : '#000000'
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(n.slice(i, i + 2), 16) / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  let h = 0
  if (d > 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6)
    else if (max === g) h = 60 * ((b - r) / d + 2)
    else h = 60 * ((r - g) / d + 4)
  }
  return { h: (h + 360) % 360, s: max === 0 ? 0 : d / max, v: max }
}

/** Acepta «7b4fd6», «#7B4FD6» o «#7b4" incompleto; devuelve el hex normalizado o null. */
export function normalizarHex(texto: string): string | null {
  const t = texto.trim().replace(/^#?/, '#').toLowerCase()
  return HEX.test(t) ? t : null
}

/** Mezcla el color con blanco (0 = igual, 1 = blanco), para textos sobre fondo oscuro. */
export function aclarar(hex: string, cuanto = 0.28): string {
  const h = normalizarHex(hex) ?? '#b3aaa3'
  const c = (i: number) => parseInt(h.slice(i, i + 2), 16)
  const m = (v: number) => Math.round(v + (255 - v) * cuanto).toString(16).padStart(2, '0')
  return `#${m(c(1))}${m(c(3))}${m(c(5))}`
}
