import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const tamanos = [
  { nombre: 'celular', width: 390, height: 844 },
  { nombre: 'tablet', width: 820, height: 1180 },
  { nombre: 'escritorio', width: 1440, height: 900 },
]

for (const t of tamanos) {
  test(`hoja de ejemplo en ${t.nombre}`, async ({ page }) => {
    await page.setViewportSize({ width: t.width, height: t.height })
    await page.goto('/demo/hoja')
    await expect(page.getByRole('heading', { level: 1, name: 'Sebastián' })).toBeVisible()
    await expect(page.getByText('d20 + 9')).toBeVisible()

    const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(desborda, 'no debe haber scroll horizontal').toBe(false)

    const axe = await new AxeBuilder({ page }).analyze()
    const graves = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(graves.map((v) => `${v.id}: ${v.help}`)).toEqual([])

    await page.screenshot({ path: `e2e/__screens__/demo-${t.nombre}.png`, fullPage: true })
  })
}
