/** Lo que el orden de turnos necesita de cada participante (espejo de combat_participants). */
export type Participante = { id: string; name: string; initiative: number | null; tiebreak: readonly number[] }

const esPrefijo = (a: readonly number[], b: readonly number[]) => a.length <= b.length && a.every((x, i) => b[i] === x)

/**
 * Debe tirar para desempatar quien tiene la misma iniciativa que otro y su lista de desempates
 * es prefijo de la del otro (igual, o el otro ya tiró y él todavía no). Espejo de
 * participant_needs_tiebreak() en 0009_efectos_turnos.sql.
 */
export function necesitaDesempate(p: Participante, todos: readonly Participante[]): boolean {
  if (p.initiative === null) return false
  return todos.some((q) => q.id !== p.id && q.initiative === p.initiative && esPrefijo(p.tiebreak, q.tiebreak))
}

function compararDesempate(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const d = (b[i] ?? 0) - (a[i] ?? 0)
    if (d !== 0) return d
  }
  return b.length - a.length
}

/** De mayor a menor iniciativa; los empates, por sus tiradas de desempate; después, por nombre. */
export function ordenarIniciativa<T extends Participante>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => {
    if (a.initiative === null || b.initiative === null) return a.initiative === null ? (b.initiative === null ? 0 : 1) : -1
    return b.initiative - a.initiative || compararDesempate(a.tiebreak, b.tiebreak) || a.name.localeCompare(b.name, 'es')
  })
}

/** Por qué todavía no se puede empezar: faltan tiradas o hay empates sin resolver. */
export function pendientes(lista: readonly Participante[]): { faltan: Participante[]; empates: Participante[] } {
  return { faltan: lista.filter((p) => p.initiative === null), empates: lista.filter((p) => necesitaDesempate(p, lista)) }
}
