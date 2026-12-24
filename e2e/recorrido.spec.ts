import { expect, test, type Page } from '@playwright/test'
import { elegirEnLista, entrar, irA, irAMisMesas, registrar, revisarAccesibilidad, salir, verToast, VISTAS, type Cuenta } from './helpers.ts'

/** Recorrido E2E principal de la spec §14 contra la API real (las dos cuentas comparten navegador). */
async function abrirMesa(page: Page, nombre = 'Crónicas') {
  await page.getByRole('link', { name: new RegExp(nombre) }).first().click()
}

async function cambiarA(page: Page, c: Cuenta) {
  await salir(page)
  await entrar(page, c)
}

for (const v of VISTAS) {
  test(`recorrido principal en ${v.nombre}`, async ({ page }) => {
    await page.setViewportSize({ width: v.width, height: v.height })

    // 1–2. Registro de jugador y máster (sin 2FA: es opcional).
    const jugador = await registrar(page, `Sebas_${v.nombre}`)
    await salir(page)
    const master = await registrar(page, `Master_${v.nombre}`)

    // 3. El máster crea la mesa con Reminiscencia tal cual.
    await page.getByRole('button', { name: 'Crear mesa' }).click()
    await page.getByLabel('Nombre de la mesa').fill('Crónicas')
    await page.getByRole('dialog').getByRole('button', { name: 'Crear mesa' }).click()
    await page.getByLabel('Reminiscencia').check()
    await page.getByRole('button', { name: 'Usar tal cual' }).click()
    await page.getByRole('button', { name: 'Guardar reglas' }).click()
    await verToast(page, 'Reglas guardadas.')
    await expect(page.getByRole('heading', { name: 'Panel del máster' })).toBeVisible()
    await irA(page, 'Miembros')
    const codigo = ((await page.locator('[data-codigo-mesa]').textContent()) ?? '').trim()

    // 4. El jugador se une con el código, crea su personaje con todo en 12 y lo envía.
    await cambiarA(page, jugador)
    await page.getByLabel('Código de la mesa').fill(codigo)
    await page.getByRole('button', { name: 'Unirse' }).click()
    await expect(page.getByRole('heading', { name: 'Crea tu personaje' })).toBeVisible()
    await page.getByLabel('Nombre del personaje').fill('Sebastián')
    await page.getByRole('button', { name: 'Crear y seguir' }).click()
    await expect(page.getByText('Repartiste todos los puntos')).toBeVisible()
    await revisarAccesibilidad(page, 'reparto')
    await page.getByRole('button', { name: 'Guardar y seguir' }).click()
    await page.getByRole('button', { name: 'Seguir a la revisión' }).click()
    await page.getByRole('button', { name: 'Enviar a aprobación' }).click()
    await verToast(page, 'Enviado al máster.')
    await expect(page.getByRole('button', { name: 'Retirar envío' })).toBeVisible()

    // 5. El máster pide cambios; el jugador corrige y reenvía; el máster aprueba.
    await cambiarA(page, master)
    await abrirMesa(page)
    await irA(page, 'Aprobaciones')
    await expect(page.locator('[data-revision="Sebastián"]')).toBeVisible()
    await revisarAccesibilidad(page, 'aprobaciones')
    await page.getByLabel('Comentario para pedir cambios').fill('Agrega un título a tu personaje')
    await page.getByRole('button', { name: 'Pedir cambios a Sebastián' }).click()
    await verToast(page, 'Le pediste cambios.')

    await cambiarA(page, jugador)
    await abrirMesa(page)
    await expect(page.getByText('Agrega un título a tu personaje')).toBeVisible()
    await page.getByLabel('Título').fill('el Errante')
    await page.getByRole('button', { name: 'Guardar y seguir' }).click()
    await expect(page.getByText('Repartiste todos los puntos')).toBeVisible()
    await page.getByRole('button', { name: 'Guardar y seguir' }).click()
    await page.getByRole('button', { name: 'Seguir a la revisión' }).click()
    await page.getByRole('button', { name: 'Enviar a aprobación' }).click()
    await verToast(page, 'Enviado al máster.')

    await cambiarA(page, master)
    await abrirMesa(page)
    await irA(page, 'Aprobaciones')
    await page.getByRole('button', { name: 'Aprobar a Sebastián' }).click()
    await verToast(page, 'Sebastián aprobado.')

    // 6. El máster crea «Espada de hueso» (arma principal, +2 FUE) y la entrega.
    await irA(page, 'Ítems')
    await page.getByRole('button', { name: 'Nuevo ítem' }).click()
    const dialogo = page.getByRole('dialog', { name: 'Nuevo ítem' })
    await dialogo.getByLabel('Nombre', { exact: true }).fill('Espada de hueso')
    // La categoría decide los campos: un arma es equipable y pide ranura y modificadores.
    await elegirEnLista(dialogo, 'Categoría', 'Arma')
    await elegirEnLista(dialogo, 'Ranura', 'Arma principal')
    await dialogo.getByRole('button', { name: 'Agregar modificador' }).click()
    await elegirEnLista(dialogo, 'Modificador 1', 'Fuerza')
    await dialogo.getByLabel('Valor', { exact: true }).fill('2')
    await dialogo.getByLabel('Oro', { exact: true }).fill('3')
    await expect(dialogo.getByText('3 oro', { exact: true })).toBeVisible()
    await revisarAccesibilidad(page, 'nuevo ítem')
    await dialogo.getByRole('button', { name: 'Guardar' }).click()
    await verToast(page, 'Guardado.')
    await irA(page, 'Panel')
    await expect(page.locator('[data-personaje="Sebastián"]')).toBeVisible()
    await revisarAccesibilidad(page, 'panel')
    await page.getByRole('button', { name: 'Entregar' }).click()
    const entregar = page.getByRole('dialog', { name: 'Entregar' })
    await entregar.getByLabel('Sebastián').check()
    await entregar.getByRole('button', { name: /Cantidad de Espada de hueso, 0\. Aumentar/ }).click()
    await entregar.getByRole('button', { name: 'Revisar entrega' }).click()
    await expect(entregar.getByText('Espada de hueso ×1')).toBeVisible()
    await entregar.getByRole('button', { name: 'Confirmar entrega' }).click()
    await verToast(page, 'Entrega realizada.')

    // 7. El jugador la equipa → FUE +3 y Ataque d20 + 4.
    await cambiarA(page, jugador)
    await abrirMesa(page)
    await expect(page.locator('[data-nombre-personaje]')).toContainText('Sebastián')
    await irA(page, 'Equipo')
    await page.locator('[data-ranura="arma_principal"]').click()
    await page.getByRole('button', { name: 'Equipar Espada de hueso' }).click()
    await expect(page.locator('[data-ranura="arma_principal"]')).toContainText('Espada de hueso')
    await revisarAccesibilidad(page, 'equipo')
    await irA(page, 'General')
    await expect(page.locator('[data-stat="fuerza"]')).toContainText('+3')
    await expect(page.locator('[data-ac="ataque"]')).toContainText('d20 + 4')

    // 8. El máster da 17.750 de XP → nivel 5.
    await cambiarA(page, master)
    await abrirMesa(page)
    await page.getByRole('button', { name: 'Dar XP' }).click()
    const xp = page.getByRole('dialog', { name: 'Dar XP' })
    await xp.getByLabel('Sebastián').check()
    await xp.getByLabel('Cantidad de XP').fill('17750')
    await xp.getByLabel('Motivo').fill('Fin del primer arco')
    await xp.getByRole('button', { name: 'Dar XP' }).click()
    await verToast(page, '¡Sebastián subió a nivel 5!')

    // 9. El jugador recibe 5 de daño y queda en Vida 15/20.
    await cambiarA(page, jugador)
    await abrirMesa(page)
    await expect(page.getByRole('heading', { name: '¡Subiste a nivel 5!' })).toBeVisible()
    await revisarAccesibilidad(page, 'subida de nivel')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.locator('[data-nivel]')).toHaveText('Nivel 5')
    const vida = page.locator('[data-recurso="vida"]')
    await vida.getByLabel('Cantidad (Vida)').fill('5')
    await vida.getByRole('button', { name: 'Sumar 5 a daño sufrido de Vida' }).click()
    await expect(vida).toContainText('15 / 20')
    await revisarAccesibilidad(page, 'hoja general')
    await irA(page, 'Inventario')
    await expect(page.getByRole('heading', { name: /^Inventario ·/ })).toBeVisible()
    await revisarAccesibilidad(page, 'inventario')

    // Auditoría de accesibilidad del resto de pantallas (spec §11.4: axe en las 3 vistas).
    for (const seccion of ['Habilidades', 'Turnos', 'Misiones', 'Información', 'Conocidos', 'Secundarias', 'Compañeros', 'Grupos', 'Negocios']) {
      await irA(page, seccion)
      await expect(page.locator('main h1, main h2').first()).toBeVisible()
      await revisarAccesibilidad(page, `jugador · ${seccion}`)
    }
    await irAMisMesas(page)
    await cambiarA(page, master)
    await abrirMesa(page)
    for (const seccion of ['Habilidades', 'Turnos', 'Razas', 'NPC', 'Notas', 'Misiones', 'Grupos', 'Negocios', 'Miembros', 'Historial', 'Reglas']) {
      await irA(page, seccion)
      await expect(page.locator('main h1').first()).toBeVisible()
      await revisarAccesibilidad(page, `máster · ${seccion}`)
    }
    await irA(page, 'Panel')
    await page.getByRole('link', { name: 'Sebastián', exact: true }).click()
    await expect(page.locator('[data-nombre-personaje]')).toContainText('Sebastián')
    await expect(page.locator('[data-recurso="vida"]')).toContainText('15 / 20')
    await revisarAccesibilidad(page, 'hoja vista por el máster')
    await irAMisMesas(page)
  })
}
