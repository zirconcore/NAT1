import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Base } from './base.ts'

export const CARPETA_MIGRACIONES = fileURLToPath(new URL('../../../db/migrations/', import.meta.url))

/**
 * Aplica en orden las migraciones de db/migrations que falten, todas en una sola transacción
 * y con un candado, así dos instancias no migran a la vez y un error no deja nada a medias.
 * Devuelve los nombres aplicados.
 */
export async function migrar(base: Base, carpeta = CARPETA_MIGRACIONES): Promise<string[]> {
  const archivos = (await readdir(carpeta)).filter((f) => /^\d{4}_[\w-]+\.sql$/.test(f)).sort()
  return base.tx(async (q) => {
    await q.query('select pg_advisory_xact_lock(724873)')
    await q.exec(`create schema if not exists app_meta;
      create table if not exists app_meta.migraciones (
        nombre text primary key,
        aplicada_en timestamptz not null default now()
      );`)
    const hechas = new Set((await q.query<{ nombre: string }>('select nombre from app_meta.migraciones')).map((f) => f.nombre))
    const aplicadas: string[] = []
    for (const archivo of archivos) {
      if (hechas.has(archivo)) continue
      await q.exec(await readFile(`${carpeta}${archivo}`, 'utf8'))
      await q.query('insert into app_meta.migraciones (nombre) values ($1)', [archivo])
      aplicadas.push(archivo)
    }
    // Las tablas nuevas quedan conectadas al tiempo real sin pasos manuales.
    const [conectar] = await q.query<{ existe: boolean }>(
      "select to_regprocedure('app_meta.conectar_avisos()') is not null as existe",
    )
    if (conectar?.existe) await q.query('select app_meta.conectar_avisos()')
    return aplicadas
  })
}

// `node server/src/db/migrar.ts`: lo usa Railway como pre-deploy command.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { leerConfig } = await import('../config.ts')
  const { abrirBase } = await import('./abrir.ts')
  const base = await abrirBase(leerConfig())
  try {
    const aplicadas = await migrar(base)
    console.log(aplicadas.length > 0 ? `Migraciones aplicadas: ${aplicadas.join(', ')}` : 'La base ya estaba al día.')
  } finally {
    await base.cerrar()
  }
}
