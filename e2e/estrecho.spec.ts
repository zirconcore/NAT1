import { expect, test } from '@playwright/test'
import { revisarAccesibilidad } from './helpers.ts'

// 320 px de ancho equivale a 1280 px con zoom al 400 % y a 640 px al 200 % (spec §11.4).
test('pantallas públicas a 320 px sin scroll horizontal y sin violaciones graves', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  for (const [ruta, titulo] of [
    ['/entrar', 'Entrar'],
    ['/registro', 'Crear cuenta'],
    ['/recuperar', 'Recupera tu cuenta'],
    ['/privacidad', 'Política de tratamiento de datos'],
    ['/creditos', 'Créditos'],
    ['/no-existe', 'No encontramos esa página'],
  ] as const) {
    await page.goto(ruta)
    await expect(page.getByRole('heading', { name: titulo, level: 1 })).toBeVisible()
    await revisarAccesibilidad(page, ruta)
  }
})
