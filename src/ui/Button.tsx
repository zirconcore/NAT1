import type { ButtonHTMLAttributes } from 'react'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> & {
  variant?: 'primary' | 'secondary'
  /** Color de la sección. En primary es el fondo (texto #151315); en secondary, el borde y el texto. */
  color?: string
}

export function Button({ variant = 'secondary', color = '#f6a983', type = 'button', className = '', style, ...rest }: Props) {
  const comun = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 font-bold transition-colors disabled:opacity-60'
  const estilo = variant === 'primary' ? { background: color, color: '#151315', ...style } : { borderColor: color, color, ...style }
  const variante = variant === 'primary' ? 'hover:brightness-110' : 'border bg-transparent hover:bg-surface-2'
  return <button type={type} className={`${comun} ${variante} ${className}`} style={estilo} {...rest} />
}
