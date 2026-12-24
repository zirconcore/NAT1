import { useId, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export function SectionPanel({
  title,
  icon,
  color,
  actions,
  children,
  className = '',
}: {
  title: string
  icon: IconName
  color: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={`rounded-card border border-line bg-surface-1 p-4 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <Icon name={icon} color={color} />
        <h2 id={id} className="m-0 font-display text-lg font-semibold" style={{ color }}>
          {title}
        </h2>
        {actions ? <div className="ml-auto">{actions}</div> : null}
      </div>
      {children}
    </section>
  )
}
