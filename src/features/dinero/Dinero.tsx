import { useState } from 'react'
import type { TemplateConfig } from '@/domain/rules/config'
import { aUnidadMinima, desglose, formatoMoneda } from '@/domain/rules/moneda'
import { TextField } from '@/ui/form'

/**
 * Cantidad de dinero escrita por denominación (Oro, Plata, Cobre…). Por dentro es un número en
 * la unidad mínima (decisión 8), así que nunca hay redondeos.
 */
export function CampoMoneda({ config, label, valor, onChange, hint }: { config: TemplateConfig; label: string; valor: number; onChange: (n: number) => void; hint?: string }) {
  const [partes, setPartes] = useState<Record<string, string>>(() => Object.fromEntries(desglose(config, valor).map((p) => [p.key, p.cantidad ? String(p.cantidad) : ''])))
  const monedas = [...config.currency].sort((a, b) => b.value - a.value)
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-1 text-sm font-semibold text-text-soft">{label}</legend>
      <div className="flex flex-wrap items-end gap-2">
        {monedas.map((m) => (
          <TextField
            key={m.key}
            className="w-24"
            label={m.name}
            type="number"
            inputMode="numeric"
            min={0}
            value={partes[m.key] ?? ''}
            onChange={(e) => {
              const sig = { ...partes, [m.key]: e.target.value }
              setPartes(sig)
              onChange(Math.max(0, aUnidadMinima(config, Object.fromEntries(Object.entries(sig).map(([k, v]) => [k, Math.max(0, Math.trunc(Number(v) || 0))])))))
            }}
          />
        ))}
      </div>
      <p className="m-0 mt-1 text-sm text-text-muted" aria-live="polite">
        {hint ? `${hint} · ` : ''}
        {formatoMoneda(config, valor)}
      </p>
    </fieldset>
  )
}

/** Saldo desglosado: «12 oro · 3 plata · 4 cobre». */
export function Saldo({ config, valor, className = '' }: { config: TemplateConfig; valor: number; className?: string }) {
  return (
    <span className={`font-display font-bold tabular ${className}`} data-saldo={valor}>
      {formatoMoneda(config, valor)}
    </span>
  )
}
