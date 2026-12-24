import { expect, test, type Page } from '@playwright/test'
import { elegirEnLista, entrar, irA, registrar, revisarAccesibilidad, salir, verToast, type Cuenta } from './helpers.ts'

/**
 * Recorrido de las modificaciones (docs/superpowers/specs/2026-12-12-modificaciones-design.md),
 * en escritorio: imagen con editor, mesa cerrada, efectos, turnos con dado virtual, consumibles,
 * dinero, grupos, negocios con cierre de periodo e historial. El resto de pantallas se audita en
 * las 3 vistas desde recorrido.spec.ts.
 */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4UWGDFTEMLQkAQfNfAVTFtrMAAAAASUVORK5CYII=', 'base64')

async function abrirMesa(page: Page) {
  await page.getByRole('link', { name: /Ecos/ }).first().click()
}
async function cambiarA(page: Page, c: Cuenta) {
  await salir(page)
  await entrar(page, c)
}

test('modificaciones: efectos, turnos, consumibles, dinero, grupos, negocios e historial', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 1366, height: 900 })
  const jugador = await registrar(page, 'Lira_mod')
  await salir(page)
  const master = await registrar(page, 'Master_mod')

  // Mesa con Reminiscencia y un personaje aprobado.
  await page.getByRole('button', { name: 'Crear mesa' }).click()
  await page.getByLabel('Nombre de la mesa').fill('Ecos')
  await page.getByRole('dialog').getByRole('button', { name: 'Crear mesa' }).click()
  await page.getByLabel('Reminiscencia').check()
  await page.getByRole('button', { name: 'Usar tal cual' }).click()
  await page.getByRole('button', { name: 'Guardar reglas' }).click()
  await verToast(page, 'Reglas guardadas.')
  await expect(page.getByRole('heading', { name: 'Panel del máster' })).toBeVisible()
  await irA(page, 'Miembros')
  const codigo = ((await page.locator('[data-codigo-mesa]').textContent()) ?? '').trim()

  await cambiarA(page, jugador)
  await page.getByLabel('Código de la mesa').fill(codigo)
  await page.getByRole('button', { name: 'Unirse' }).click()
  await page.getByLabel('Nombre del personaje').fill('Lira')
  await page.getByRole('button', { name: 'Crear y seguir' }).click()
  await expect(page.getByText('Repartiste todos los puntos')).toBeVisible()
  await page.getByRole('button', { name: 'Guardar y seguir' }).click()
  await page.getByRole('button', { name: 'Seguir a la revisión' }).click()
  await page.getByRole('button', { name: 'Enviar a aprobación' }).click()
  await verToast(page, 'Enviado al máster.')

  await cambiarA(page, master)
  await abrirMesa(page)
  await irA(page, 'Aprobaciones')
  await page.getByRole('button', { name: 'Aprobar a Lira' }).click()
  await verToast(page, 'Lira aprobado.')

  // Ítem consumible: la categoría Poción pide usos y efectos al usarlo.
  await irA(page, 'Ítems')
  await page.getByRole('button', { name: 'Nuevo ítem' }).click()
  const item = page.getByRole('dialog', { name: 'Nuevo ítem' })
  await item.getByLabel('Nombre', { exact: true }).fill('Poción menor')
  await elegirEnLista(item, 'Categoría', 'Poción')
  await item.getByRole('button', { name: 'Agregar efecto' }).click()
  await item.getByLabel('Cuánto', { exact: true }).fill('3')
  await expect(item.getByText('Recupera 3 de Vida')).toBeVisible()
  await revisarAccesibilidad(page, 'ítem consumible')
  await item.getByRole('button', { name: 'Guardar' }).click()
  await verToast(page, 'Guardado.')

  // En la hoja: entregar el ítem, dar dinero y aplicar un efecto.
  await irA(page, 'Panel')
  await page.getByRole('link', { name: 'Lira', exact: true }).click()
  await page.getByRole('link', { name: 'Inventario' }).first().click()
  await elegirEnLista(page, 'Entregar ítem', 'Poción menor')
  await page.getByRole('button', { name: 'Entregar', exact: true }).click()
  await verToast(page, 'Ítem entregado.')
  await page.getByRole('button', { name: 'Dar o quitar' }).click()
  const dinero = page.getByRole('dialog', { name: 'Dinero' })
  await dinero.getByLabel('Oro', { exact: true }).fill('2')
  await dinero.getByRole('button', { name: 'Guardar' }).click()
  await verToast(page, 'Diste 2 oro.')
  await expect(page.locator('[data-saldo]')).toHaveText('2 oro')
  await revisarAccesibilidad(page, 'inventario del máster')

  await page.getByRole('link', { name: 'General' }).first().click()
  await expect(page.locator('[data-stat="fuerza"]')).toBeVisible()
  await page.getByRole('button', { name: 'Aplicar efecto' }).click()
  const efecto = page.getByRole('dialog', { name: /Aplicar efecto a Lira/ })
  await efecto.getByRole('button', { name: 'Aplicar' }).click()
  await verToast(page, 'Efecto aplicado a Lira.')
  await expect(page.locator('[data-efectos]')).toContainText('2 turnos · por Máster')
  await revisarAccesibilidad(page, 'hoja general como el Excel')

  // Turnos: iniciativa con dado virtual, ronda y fin del combate quitando los temporales.
  await irA(page, 'Turnos')
  await page.getByRole('button', { name: 'Iniciar combate' }).click()
  await page.getByRole('dialog', { name: 'Iniciar combate' }).getByRole('button', { name: 'Iniciar' }).click()
  await page.getByRole('button', { name: 'Dado virtual para iniciativa de lira' }).click()
  await expect(page.locator('[data-participante="Lira"]')).toContainText(/Iniciativa \d+|\d+/)
  await revisarAccesibilidad(page, 'turnos: iniciativa')
  await page.getByRole('button', { name: 'Empezar rondas' }).click()
  await expect(page.locator('[data-turno-actual]')).toContainText('Lira')
  await page.getByRole('button', { name: 'Siguiente turno' }).click()
  await expect(page.getByRole('list', { name: 'Orden de la ronda 2' })).toBeVisible()
  await revisarAccesibilidad(page, 'turnos: ronda')
  await page.getByRole('button', { name: 'Terminar combate' }).click()
  await page.getByRole('dialog', { name: 'Terminar el combate' }).getByRole('button', { name: 'Terminar' }).click()
  await verToast(page, 'Combate terminado.')

  // Mesa cerrada: el jugador solo mira.
  await page.getByRole('button', { name: 'Cerrar mesa' }).first().click()
  await expect(page.locator('[data-mesa-cerrada]')).toBeVisible()
  await cambiarA(page, jugador)
  await abrirMesa(page)
  await expect(page.locator('[data-mesa-cerrada]')).toBeVisible()
  await irA(page, 'Inventario')
  await expect(page.getByRole('button', { name: 'Usar Poción menor' })).toBeDisabled()
  await cambiarA(page, master)
  await abrirMesa(page)
  await page.getByRole('button', { name: 'Abrir mesa' }).first().click()
  await expect(page.locator('[data-mesa-cerrada]')).toHaveCount(0)

  // El jugador: retrato con el editor de imágenes, usar el consumible, crear grupo y proponer negocio.
  await cambiarA(page, jugador)
  await abrirMesa(page)
  await page.getByLabel('Cambiar retrato').setInputFiles({ name: 'retrato.png', mimeType: 'image/png', buffer: PNG })
  const editor = page.getByRole('dialog')
  await expect(editor.getByLabel('Zoom')).toBeVisible()
  await revisarAccesibilidad(page, 'editor de imágenes')
  await editor.getByRole('button', { name: 'Voltear horizontal' }).click()
  await editor.getByRole('button', { name: 'Usar imagen' }).click()
  await expect(page.getByRole('img', { name: 'Retrato de Lira' }).first()).toBeVisible()

  await irA(page, 'Inventario')
  await expect(page.locator('[data-saldo]')).toHaveText('2 oro')
  await page.getByRole('button', { name: 'Usar Poción menor' }).click()
  await page.getByRole('dialog', { name: 'Usar Poción menor' }).getByRole('button', { name: 'Usar', exact: true }).click()
  await verToast(page, 'Usaste Poción menor.')
  await expect(page.locator('[data-objeto="Poción menor"]')).toHaveCount(0)

  await irA(page, 'Grupos')
  await page.getByRole('button', { name: 'Crear grupo' }).click()
  const grupo = page.getByRole('dialog', { name: 'Crear grupo' })
  await grupo.getByLabel('Nombre del grupo').fill('Los Cuervos')
  await grupo.getByRole('button', { name: 'Crear' }).click()
  await verToast(page, 'Grupo creado.')
  await expect(page.getByRole('list', { name: 'Grupos' })).toContainText('Líder: Lira')
  await revisarAccesibilidad(page, 'grupos')

  await irA(page, 'Negocios')
  await page.getByRole('button', { name: 'Proponer negocio' }).click()
  const propuesta = page.getByRole('dialog', { name: 'Proponer negocio' })
  await propuesta.getByLabel('Nombre del negocio').fill('La Forja')
  await propuesta.getByRole('button', { name: 'Proponer' }).click()
  await verToast(page, 'Propuesta enviada al máster.')

  // El máster aprueba, registra una venta y cierra el periodo; el historial lo muestra todo.
  await cambiarA(page, master)
  await abrirMesa(page)
  await irA(page, 'Negocios')
  await page.getByRole('button', { name: /La Forja/ }).click()
  const negocio = page.getByRole('dialog', { name: 'La Forja' })
  await negocio.getByRole('button', { name: 'Aprobar' }).click()
  await expect(negocio.getByText('Activo')).toBeVisible()
  await negocio.getByLabel('Oro', { exact: true }).fill('1')
  await negocio.getByRole('button', { name: 'Registrar' }).click()
  await verToast(page, 'Venta registrada: 1 oro.')
  await negocio.getByRole('button', { name: 'Cerrar periodo' }).click()
  const cierre = page.getByRole('dialog', { name: 'Cerrar periodo de La Forja' })
  await cierre.getByRole('button', { name: 'Calcular' }).click()
  await expect(cierre.locator('[data-cierre]')).toContainText('Lira')
  await revisarAccesibilidad(page, 'cierre de periodo')
  await cierre.getByRole('button', { name: 'Confirmar cierre' }).click()
  await verToast(page, 'Periodo cerrado: el dinero llegó a los saldos.')
  await page.keyboard.press('Escape')

  await irA(page, 'Historial')
  await expect(page.locator('[data-cambio]').first()).toBeVisible()
  await expect(page.getByRole('list', { name: 'Cambios' })).toContainText('Lira')
  await revisarAccesibilidad(page, 'historial')
})
