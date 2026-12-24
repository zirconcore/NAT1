import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin'
import { Flip } from 'gsap/Flip'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'

gsap.registerPlugin(useGSAP, Flip, DrawSVGPlugin)

/**
 * Animación con GSAP (spec §11.5): solo transform y opacidad, 150–350 ms, power2/power3.out.
 * Con «reducir movimiento» las duraciones pasan a 0 mediante gsap.matchMedia.
 */
let reducido = false
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  gsap.matchMedia().add({ reducir: '(prefers-reduced-motion: reduce)', normal: '(prefers-reduced-motion: no-preference)' }, (ctx) => {
    reducido = Boolean(ctx.conditions?.reducir)
  })
}
export const dur = (s: number) => (reducido ? 0 : s)
export { Flip, gsap }

/** Fundido + y:8 px al cambiar de ruta o pestaña. */
export function Transicion({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  useGSAP(
    () => {
      gsap.fromTo(ref.current, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: dur(0.25), ease: 'power2.out', clearProps: 'transform' })
    },
    { dependencies: [pathname], scope: ref },
  )
  return <div ref={ref}>{children}</div>
}

/** Entrada escalonada de una lista (máx. 12 elementos animados; las largas no se animan). */
export function useEscalonado<T extends HTMLElement>(clave: unknown) {
  const ref = useRef<T>(null)
  useGSAP(
    () => {
      const hijos = ref.current ? Array.from(ref.current.children).slice(0, 12) : []
      if (hijos.length === 0 || (ref.current?.children.length ?? 0) > 40) return
      gsap.from(hijos, { autoAlpha: 0, y: 6, duration: dur(0.2), ease: 'power2.out', stagger: dur(0.03), clearProps: 'all' })
    },
    { dependencies: [clave], scope: ref },
  )
  return ref
}

/** Número que cuenta hasta el valor nuevo y destella al cambiar. */
export function NumeroAnimado({ valor, className }: { valor: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const anterior = useRef(valor)
  useGSAP(
    () => {
      const desde = anterior.current
      anterior.current = valor
      if (desde === valor || !ref.current) return
      const obj = { v: desde }
      gsap.to(obj, {
        v: valor,
        duration: dur(0.35),
        ease: 'power2.out',
        onUpdate: () => {
          if (ref.current) ref.current.textContent = String(Math.round(obj.v))
        },
      })
      gsap.fromTo(ref.current, { scale: 1.15 }, { scale: 1, duration: dur(0.3), ease: 'power3.out' })
    },
    { dependencies: [valor], scope: ref },
  )
  return (
    <span ref={ref} className={`inline-block ${className ?? ''}`}>
      {valor}
    </span>
  )
}

const CLAVE_NIVEL = (id: string) => `grimorio.nivel-visto.${id}`

/**
 * Sigilo de subida de nivel dibujado con DrawSVG (1,2 s, se puede saltar). Aparece la primera
 * vez que el jugador ve su hoja con un nivel mayor que el último que vio.
 */
export function SubidaDeNivel({ characterId, nivel }: { characterId: string; nivel: number }) {
  const [mostrar, setMostrar] = useState<number | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const dialogo = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    let visto: number | null = null
    try {
      const raw = window.localStorage.getItem(CLAVE_NIVEL(characterId))
      visto = raw === null ? null : Number(raw)
      window.localStorage.setItem(CLAVE_NIVEL(characterId), String(nivel))
    } catch {
      return
    }
    // Se lee localStorage (sistema externo) al montar: por eso el estado se fija aquí.
    // oxlint-disable-next-line react/set-state-in-effect
    if (visto !== null && nivel > visto) setMostrar(nivel)
  }, [characterId, nivel])
  useEffect(() => {
    if (mostrar !== null && dialogo.current && !dialogo.current.open) dialogo.current.showModal()
  }, [mostrar])
  useGSAP(
    () => {
      if (mostrar === null || !svg.current) return
      const tl = gsap.timeline()
      tl.from(svg.current.querySelectorAll('.trazo'), { drawSVG: '0%', duration: dur(1.2), ease: 'power2.out', stagger: dur(0.08) })
      tl.from(svg.current.querySelector('.cifra'), { autoAlpha: 0, scale: 0.7, transformOrigin: '50% 50%', duration: dur(0.3), ease: 'power3.out' }, dur(0.6))
    },
    { dependencies: [mostrar] },
  )
  const cerrar = () => {
    dialogo.current?.close()
    setMostrar(null)
  }
  if (mostrar === null) return null
  return (
    <dialog ref={dialogo} aria-labelledby="subida-nivel" onCancel={cerrar} className="hoja-dialogo m-auto rounded-card border border-ambar/60 bg-surface-1 p-6 text-center text-text">
      <svg ref={svg} viewBox="0 0 200 200" width="200" height="200" aria-hidden="true" className="mx-auto">
        <circle className="trazo" cx="100" cy="100" r="88" fill="none" stroke="#e6b450" strokeWidth="2" />
        <circle className="trazo" cx="100" cy="100" r="70" fill="none" stroke="#f0cb7e" strokeWidth="1.5" />
        <path className="trazo" d="M100 18 L171 141 L29 141 Z" fill="none" stroke="#f08a5d" strokeWidth="2" strokeLinejoin="round" />
        <path className="trazo" d="M100 182 L29 59 L171 59 Z" fill="none" stroke="#f6a983" strokeWidth="1.5" strokeLinejoin="round" />
        <text className="cifra" x="100" y="116" textAnchor="middle" fontSize="46" fontWeight="700" fill="#f0cb7e" fontFamily="Literata Variable, Georgia, serif">
          {mostrar}
        </text>
      </svg>
      <h2 id="subida-nivel" className="m-0 mt-2 font-display text-2xl font-semibold text-ambar-ink">
        ¡Subiste a nivel {mostrar}!
      </h2>
      <button type="button" onClick={cerrar} autoFocus className="mt-4 min-h-11 rounded-control bg-ambar px-5 font-bold text-[#151315]">
        Continuar
      </button>
    </dialog>
  )
}
