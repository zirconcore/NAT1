import { expect, test } from '@playwright/test'
import { activar2fa, entrar, leerBuzon, registrar, revisarAccesibilidad, salir, totp, verToast, VISTAS } from './helpers.ts'

for (const v of VISTAS) {
  test(`cuentas en ${v.nombre}: registro, 2FA opcional, login, recuperación y ajustes`, async ({ page }) => {
    await page.setViewportSize({ width: v.width, height: v.height })
    // Registro sin celular ni 2FA: el código del correo basta para entrar.
    const c = await registrar(page, `Ana_${v.nombre}`, { revisar: true })
    await revisarAccesibilidad(page, 'inicio')

    await page.goto('/ajustes')
    await expect(page.getByRole('heading', { name: 'Ajustes de la cuenta' })).toBeVisible()
    await expect(page.getByText(/Es opcional\. Si lo activas/)).toBeVisible()
    await revisarAccesibilidad(page, 'ajustes sin 2FA')

    // Sin 2FA, entrar pide solo la contraseña.
    await salir(page)
    await revisarAccesibilidad(page, 'entrar')
    await entrar(page, c)

    // Activar el 2FA desde Ajustes; desde ahora el login pide el código.
    await activar2fa(page, c, { revisar: true })
    await revisarAccesibilidad(page, 'ajustes con 2FA')
    await salir(page)
    await entrar(page, c)

    // Recuperación: enlace del buzón → TOTP → contraseña nueva.
    await salir(page)
    await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click()
    await expect(page.getByRole('heading', { name: 'Recupera tu cuenta' })).toBeVisible()
    await page.getByLabel('Correo').fill(c.email)
    await page.getByRole('button', { name: 'Enviar enlace' }).click()
    await expect(page.getByText(/Si existe una cuenta/)).toBeVisible()
    const enlace = await leerBuzon(page, c.email, 'enlace')
    await page.goto(enlace)
    await expect(page.getByRole('heading', { name: 'Confirma que eres tú' })).toBeVisible()
    await page.getByLabel('Código de tu app autenticadora').fill(await totp(c.secret))
    await page.getByRole('button', { name: 'Confirmar' }).click()
    await page.getByLabel('Contraseña nueva').fill('otra-clave-segura-2')
    await page.getByLabel('Repite la contraseña').fill('otra-clave-segura-2')
    await page.getByRole('button', { name: 'Guardar contraseña' }).click()
    await expect(page.getByRole('heading', { name: 'Tus mesas' })).toBeVisible()
    c.clave = 'otra-clave-segura-2'

    // Cambiar la contraseña pide la actual; desactivar el 2FA pide un código vigente.
    await page.goto('/ajustes')
    await page.getByLabel('Contraseña actual', { exact: true }).fill('no-es-esta-clave')
    await page.getByLabel('Contraseña nueva', { exact: true }).fill('tercera-clave-segura')
    await page.getByLabel('Repítela').fill('tercera-clave-segura')
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
    await expect(page.getByText('La contraseña actual no es correcta.')).toBeVisible()
    await page.getByLabel('Contraseña actual', { exact: true }).fill(c.clave)
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
    await verToast(page, /Contraseña cambiada/)
    c.clave = 'tercera-clave-segura'

    await page.getByLabel('Código actual de tu app').fill(await totp(c.secret))
    await page.getByRole('button', { name: 'Desactivar 2FA' }).click()
    await verToast(page, '2FA desactivado.')
    c.secret = ''
    await salir(page)
    await entrar(page, c)
  })
}
