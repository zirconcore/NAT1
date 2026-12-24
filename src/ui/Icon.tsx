const RUTAS = {
  hoja: 'M6 3h12v18H6Z M9 8h6M9 12h6M9 16h4',
  habilidades: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 8l1.5 2.5L16 12l-2.5 1.5L12 16l-1.5-2.5L8 12l2.5-1.5Z',
  equipo: 'M20 4 9 15M20 4h-5M20 4v5M7 13l4 4M5 19l3-3',
  inventario: 'M4 8h16v12H4Z M8 8V5h8v3M4 13h16',
  misiones: 'M5 4v17M5 4h12l-3 4 3 4H5',
  informacion: 'M4 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H4Z M20 5h-6M20 5v13h-6',
  conocidos: 'M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7Z M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .8 3 2.8 3 6',
  debilidades: 'M12 4 21 20H3Z M12 10v4M12 17v.5',
  escudo: 'M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6Z',
  estadisticas: 'M12 3 20 7.5v9L12 21l-8-4.5v-9Z M12 7l4.5 7.5h-9Z',
  vida: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z',
  mana: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z',
  cordura: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z M12 9a3 3 0 1 1 0 6a3 3 0 1 1 0-6Z',
  forja: 'M4 15h12l4-4H8Z M7 15v3h6v-3M10 18v3 M14 4l1 3M18 5l-1.5 2.5M10 5l1.5 2.5',
  panel: 'M4 4h7v7H4Z M13 4h7v4h-7Z M13 10h7v10h-7Z M4 13h7v7H4Z',
  libro: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z M5 17a3 3 0 0 1 3-3h10',
  check: 'M4 12.5 9 17.5 20 6.5',
  engranaje: 'M12 9a3 3 0 1 1 0 6a3 3 0 1 1 0-6Z M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
  monedas: 'M4 8c0-1.7 2.7-3 6-3s6 1.3 6 3-2.7 3-6 3-6-1.3-6-3Z M4 8v4c0 1.7 2.7 3 6 3s6-1.3 6-3V8 M8 15v3c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.2-1.3-2.2-3.3-2.7',
  mas: 'M5 11a1 1 0 1 1 0 2a1 1 0 1 1 0-2Z M12 11a1 1 0 1 1 0 2a1 1 0 1 1 0-2Z M19 11a1 1 0 1 1 0 2a1 1 0 1 1 0-2Z',
  campana: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4Z M10 20a2 2 0 0 0 4 0',
  mascara: 'M4 5c3 1 13 1 16 0v6c0 5-4 9-8 9s-8-4-8-9Z M8 10h2M14 10h2M9 15c2 1.3 4 1.3 6 0',
  pergamino: 'M7 4h11v13a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-1h11v1a3 3 0 0 0 3 3 M7 4a2 2 0 0 0-2 2v10 M10 8h5M10 12h5',
  raza: 'M12 21c-5-3-8-7-8-11a8 8 0 0 1 16 0c0 4-3 8-8 11Z M12 21V9M12 13l-3-2M12 16l3-2',
  regalo: 'M4 10h16v10H4Z M3 7h18v3H3Z M12 7v13 M12 7c-2-3-5-3-5-1s3 1 5 1 5 1 5-1-3-2-5 1',
  estrella: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z',
  salir: 'M14 4h5v16h-5 M10 8l-4 4 4 4M6 12h10',
  mesas: 'M3 9h18l-2 3H5Z M6 12v8M18 12v8M9 9V5h6v4',
  casco: 'M5 14a7 7 0 0 1 14 0v3H5Z M9 17v3M15 17v3M12 7v4',
  hombrera: 'M4 14c0-5 4-8 8-8s8 3 8 8 M4 14h16 M8 14v-3M16 14v-3',
  pechera: 'M6 4l3 2h6l3-2 2 5-3 2v9H7v-9L4 9Z',
  anillo: 'M12 9a6 6 0 1 1 0 12a6 6 0 1 1 0-12Z M9 9l3-5 3 5',
  grebas: 'M8 3h8v9l-1 9H9l-1-9Z M8 8h8',
  arma: 'M20 4 9 15M20 4h-5M20 4v5M7 13l4 4M5 19l3-3',
  botas: 'M7 3h6v9l6 3v5H5v-5l2-2Z M5 17h14',
  daga: 'M15 3l-1 9-2 2-2-2-1-9 3-1Z M7 14h10 M12 16v5',
  amuleto: 'M7 3l5 7 5-7 M12 10a4 4 0 1 1 0 8a4 4 0 1 1 0-8Z',
  mochila: 'M7 7a5 5 0 0 1 10 0v13H7Z M9 7V5h6v2 M7 13h10M10 13v3h4v-3',
  candado: 'M6 11h12v10H6Z M8 11V8a4 4 0 0 1 8 0v3 M12 15v2',
  candadoAbierto: 'M6 11h12v10H6Z M8 11V8a4 4 0 0 1 7.5-2 M12 15v2',
  historial: 'M4 12a8 8 0 1 0 2.4-5.7 M4 4v4h4 M12 8v4l3 2',
  dado: 'M12 3 20 7.5v9L12 21l-8-4.5v-9Z M12 3v6M4 7.5 12 9l8-1.5M12 9l-5 7.5h10Z',
  turnos: 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9',
  grupo: 'M6 3h12v15l-6-3-6 3Z M9 8h6',
  negocio: 'M4 9l1.5-5h13L20 9 M4 9c0 1.5 1.3 2.5 2.7 2.5S9.3 10.5 9.3 9c0 1.5 1.3 2.5 2.7 2.5s2.7-1 2.7-2.5c0 1.5 1.3 2.5 2.6 2.5S20 10.5 20 9 M5 11.5V20h14v-8.5 M10 20v-5h4v5',
  mano: 'M8 13V6a1.5 1.5 0 0 1 3 0v6 M11 11V4.5a1.5 1.5 0 0 1 3 0V11 M14 11V6a1.5 1.5 0 0 1 3 0v7c0 4-2.5 7-6 7-2.5 0-4-1.3-5.5-3.5L3.8 13a1.5 1.5 0 0 1 2.4-1.8L8 13',
} as const

export type IconName = keyof typeof RUTAS

export const ICONOS_RANURA = ['casco', 'hombrera', 'pechera', 'mano', 'anillo', 'grebas', 'arma', 'botas', 'daga', 'amuleto', 'mochila'] as const satisfies readonly IconName[]

/** Ícono de una ranura de la configuración (texto libre); si no existe, el genérico de equipo. */
export const iconoRanura = (icon: string): IconName => ((ICONOS_RANURA as readonly string[]).includes(icon) ? (icon as IconName) : 'equipo')

export function Icon({
  name,
  color = 'currentColor',
  size = 20,
  label,
}: {
  name: IconName
  color?: string
  size?: number
  label?: string
}) {
  const accesibilidad = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="flex-none"
      {...accesibilidad}
    >
      <path d={RUTAS[name]} />
    </svg>
  )
}
