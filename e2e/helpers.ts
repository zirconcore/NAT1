import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page } from '@playwright/test'
import * as OTPAuth from 'otpauth'

export const VISTAS = [
  { nombre: 'celular', width: 390, height: 844 },
  { nombre: 'tablet', width: 820, height: 1180 },
  { nombre: 'escritorio', width: 1440, height: 900 },
] as const

// La API no acepta dos veces el mismo código de 30 s: cada llamada usa el paso siguiente y, si ya
// se usaron los tres que la API tolera (anterior, actual y siguiente), espera al próximo.
const ultimoPaso = new Map<string, number>()
/** Código TOTP aceptable que aún no se usó para ese secreto (lo que haría la app autenticadora). */
export async function totp(secret: string): Promise<string> {
  for (;;) {
    const actual = Math.floor(Date.now() / 30_000)
    const paso = Math.max(actual - 1, (ultimoPaso.get(secret) ?? actual - 2) + 1)
    if (paso <= actual + 1) {
      ultimoPaso.set(secret, paso)
      return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret), digits: 6, period: 30, algorithm: 'SHA1' }).generate({ timestamp: paso * 30_000 })
    }
    await new Promise((r) => setTimeout(r, (actual + 1) * 30_000 - Date.now() + 200))
  }
}

/** Sin violaciones serias ni críticas de axe, y sin scroll horizontal. */
export async function revisarAccesibilidad(page: Page, donde: string) {
  // Espera a que terminen las transiciones de GSAP (≤ 350 ms): con opacidad parcial el contraste baja.
  await page.waitForTimeout(450)
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const graves = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(graves.map((v) => `${donde}: ${v.id} → ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
  const { desborde, culpables } = await page.evaluate(() => {
    const ancho = document.documentElement.clientWidth
    // Los elementos más profundos que se salen por la derecha, para saber qué arreglar.
    // El primero de cada rama que se sale (su padre todavía cabe): ahí está el problema.
    const recorta = (e: Element) => ['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(e).overflowX)
    const dentroDeScroll = (e: Element) => {
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (recorta(a)) return true
      return false
    }
    const visibles = [...document.querySelectorAll('body *')].filter((e) => {
      const padre = e.parentElement
      return e.getBoundingClientRect().right > ancho + 1 && (!padre || padre.getBoundingClientRect().right <= ancho + 1 || recorta(padre)) && !dentroDeScroll(e)
    })
    return {
      desborde: document.documentElement.scrollWidth - ancho,
      culpables: visibles.slice(0, 4).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 60)} «${(e.textContent ?? '').trim().slice(0, 30)}»`),
    }
  })
  expect(desborde, `${donde}: scroll horizontal (${culpables.join(' | ')})`).toBeLessThanOrEqual(1)
}

/** Lee del buzón de desarrollo el último código (6 dígitos) o enlace enviado a un destino. */
export async function leerBuzon(page: Page, destino: string, tipo: 'codigo' | 'enlace' = 'codigo'): Promise<string> {
  await page.getByRole('button', { name: /Buzón dev/ }).click()
  const dialogo = page.getByRole('dialog', { name: 'Buzón de desarrollo' })
  const msg = dialogo.locator(`[data-mensaje="${destino}"]`).first()
  await expect(msg).toBeVisible()
  let valor: string
  if (tipo === 'enlace') {
    valor = (await msg.getByRole('link').getAttribute('href')) ?? ''
  } else {
    const texto = (await msg.textContent()) ?? ''
    valor = /es (\d{6})/.exec(texto)?.[1] ?? ''
  }
  await dialogo.getByRole('button', { name: 'Cerrar' }).click()
  expect(valor).not.toBe('')
  return valor
}

export type Cuenta = { nick: string; email: string; clave: string; secret: string }

/** Registro: datos, código del correo y adentro. Sin celular y sin 2FA (es opcional). Termina en "Tus mesas". */
export async function registrar(page: Page, base: string, opciones: { revisar?: boolean } = {}): Promise<Cuenta> {
  // Todas las pruebas comparten la API: el nick lleva un sufijo para no chocar entre pruebas ni corridas.
  const nick = `${base.slice(0, 16)}_${Math.random().toString(36).slice(2, 5)}`
  const cuenta: Cuenta = { nick, email: `${nick.toLowerCase()}@example.com`, clave: 'clave-muy-segura-1', secret: '' }
  await page.goto('/registro')
  await page.getByLabel('Nombre', { exact: true }).fill('Ana')
  await page.getByLabel('Apellido').fill('Ríos')
  await page.getByLabel('Nick').fill(nick)
  await expect(page.getByText('Disponible')).toBeVisible()
  await page.getByLabel('Correo').fill(cuenta.email)
  await page.getByLabel('Contraseña').fill(cuenta.clave)
  await page.getByLabel(/Acepto la/).check()
  if (opciones.revisar) await revisarAccesibilidad(page, 'registro')
  await page.getByRole('button', { name: 'Crear cuenta' }).click()

  await expect(page.getByRole('heading', { name: 'Verifica tu correo' })).toBeVisible()
  const codigoCorreo = await leerBuzon(page, cuenta.email)
  await page.getByLabel('Código de 6 dígitos').fill(codigoCorreo)
  if (opciones.revisar) await revisarAccesibilidad(page, 'verificar correo')
  await page.getByRole('button', { name: 'Verificar correo' }).click()
  await expect(page.getByRole('heading', { name: 'Tus mesas' })).toBeVisible()
  return cuenta
}

/** Activa el 2FA desde Ajustes y guarda el secreto en la cuenta. Vuelve a "Tus mesas". */
export async function activar2fa(page: Page, c: Cuenta, opciones: { revisar?: boolean } = {}) {
  await page.goto('/ajustes')
  await expect(page.getByRole('heading', { name: 'Ajustes de la cuenta' })).toBeVisible()
  await page.getByRole('button', { name: 'Activar 2FA' }).click()
  const dialogo = page.getByRole('dialog', { name: 'Activar 2FA' })
  c.secret = ((await dialogo.locator('[data-totp-secret]').textContent()) ?? '').trim()
  if (opciones.revisar) await revisarAccesibilidad(page, '2fa activar')
  await dialogo.getByLabel('Código que muestra la app').fill(await totp(c.secret))
  await dialogo.getByRole('button', { name: 'Activar 2FA' }).click()
  const codigos = page.getByRole('dialog', { name: 'Tus códigos de respaldo' })
  await expect(codigos.locator('[data-codigo-respaldo]')).toHaveCount(8)
  await codigos.getByLabel('Los guardé en un lugar seguro').check()
  await codigos.getByRole('button', { name: 'Listo' }).click()
  await expect(page.getByText('Te quedan 8 sin usar.')).toBeVisible()
}

export async function salir(page: Page) {
  await page.getByRole('button', { name: 'Salir' }).click()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
}

/** Entra con correo y contraseña; si la cuenta tiene 2FA, escribe el código. */
export async function entrar(page: Page, c: Cuenta) {
  if (!page.url().endsWith('/entrar')) await page.goto('/entrar')
  await page.getByLabel('Correo').fill(c.email)
  await page.getByLabel('Contraseña').fill(c.clave)
  await page.getByRole('button', { name: 'Entrar' }).click()
  if (c.secret) {
    await expect(page.getByRole('heading', { name: 'Código de verificación' })).toBeVisible()
    await page.getByLabel('Código de tu app autenticadora').fill(await totp(c.secret))
    await page.getByRole('button', { name: 'Confirmar' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Tus mesas' })).toBeVisible()
}

/** Espera un toast visible con ese texto (la región aria-live repite el texto oculto). */
export async function verToast(page: Page, texto: string | RegExp) {
  await expect(page.locator('[data-toast]').filter({ hasText: texto }).first()).toBeVisible()
}

/**
 * Abre una sección de la mesa: enlace visible (barra lateral o inferior) o el menú "Más" en el celular.
 * La navegación cambia cuando el máster termina la configuración (los avisos llegan en vivo), así que
 * si el enlace se mueve mientras se hace clic, se vuelve a buscar.
 */
export async function irA(page: Page, nombre: string) {
  await expect(page.locator('nav[aria-label^="Mesa"]').filter({ visible: true }).first()).toBeVisible()
  for (let intento = 0; intento < 4; intento++) {
    const visible = page.getByRole('link', { name: nombre, exact: true }).filter({ visible: true })
    try {
      if ((await visible.count()) > 0) {
        await visible.first().click({ timeout: 4_000 })
      } else {
        await page.getByRole('button', { name: 'Más', exact: true }).click({ timeout: 4_000 })
        await page.getByRole('dialog', { name: 'Más opciones' }).getByRole('link', { name: nombre, exact: true }).click({ timeout: 4_000 })
      }
      return
    } catch (e) {
      if (intento === 3) throw e
      await page.keyboard.press('Escape').catch(() => {})
    }
  }
}

export async function irAMisMesas(page: Page) {
  await page.getByRole('link', { name: /Mis mesas/ }).filter({ visible: true }).first().click()
  await expect(page.getByRole('heading', { name: 'Tus mesas' })).toBeVisible()
}

/** Elige en una lista con buscador: escribe y toma la primera coincidencia con Enter. */
export async function elegirEnLista(donde: Page | Locator, etiqueta: string, texto: string) {
  const campo = donde.getByRole('combobox', { name: etiqueta, exact: true })
  await campo.click()
  await campo.fill(texto)
  await campo.press('Enter')
}
