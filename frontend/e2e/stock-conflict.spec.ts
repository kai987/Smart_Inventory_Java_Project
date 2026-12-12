import { expect, test, type Page } from '@playwright/test'

test('dashboard skips full catalog and a stale stock editor cannot overwrite a newer quantity', async ({ page, context }) => {
  const catalogRequests: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/products') catalogRequests.push(request.url())
  })
  await page.goto('/login')
  await page.getByRole('button', { name: 'Fill Admin Demo' }).click()
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Inventory metrics' })).toBeVisible()
  expect(catalogRequests).toHaveLength(0)

  async function edit(tab: Page) {
    await tab.getByRole('button', { name: 'Update stock for Laptop', exact: true }).click()
    return tab.getByRole('dialog').getByLabel('Stock', { exact: true })
  }
  async function save(tab: Page, value: number) {
    const input = await edit(tab)
    await input.fill(String(value))
    await tab.getByRole('button', { name: 'Save stock', exact: true }).click()
    await expect(tab.getByRole('dialog')).toHaveCount(0)
  }

  await page.goto('/admin/products')
  const initial = Number(await (await edit(page)).inputValue())
  const other = await context.newPage()
  await other.goto('/admin/products')
  await save(other, initial + 1)
  try {
    const saveButton = page.getByRole('button', { name: 'Save stock', exact: true })
    await saveButton.click()
    await expect(page.getByRole('alert')).toContainText('Stock changed')
    await expect(saveButton).toBeDisabled()
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(page.getByRole('row').filter({ hasText: 'Laptop' }).getByRole('cell').nth(4)).toHaveText(String(initial + 1))
    await expect(await edit(page)).toHaveValue(String(initial + 1))
  } finally {
    await other.reload()
    await save(other, initial)
    await other.close()
  }
})
