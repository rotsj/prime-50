import { expect, test } from '@playwright/test'
import { createServer } from 'vite'
import { defaultPack } from '../src/packs/registry'

// Exercise the real picker, Cache Storage, image decoder and WebGL path.
// Only this local test server registers an alias of the existing assets.
test('stages a temporary set on one canvas and releases it on background or failure', async ({ page }) => {
  const server = await createServer({
    server: { host: '127.0.0.1', port: 5281, hmr: false, open: false },
    logLevel: 'error',
    plugins: [
      {
        name: 'test-pack',
        enforce: 'pre',
        transform(code, id) {
          if (!id.endsWith('/src/packs/registry.ts')) return
          return (
            code +
            `
          ;(packs as Pack[]).push(definePack({
            themeId: 'test', name: 'Test', version: 2, studio: 'studio.webp',
            tokens: { accent: '#224466' },
            persona: { personaId: 'alias', version: 3, model: 'instructor.glb', posters: { squat: 'moves/squat.webp' } },
          }))
        `
          )
        },
      },
    ],
  })
  try {
    await server.listen()
    const requests: string[] = []
    let allowModel!: () => void
    const gate = new Promise<void>((resolve) => {
      allowModel = resolve
    })
    let corrupt = false
    await page.route(
      (url) => url.pathname.startsWith('/packs/'),
      async (route) => {
        const path = new URL(route.request().url()).pathname
        requests.push(path)
        if (path.endsWith('.glb')) {
          await gate
          if (corrupt) return route.fulfill({ contentType: 'model/gltf-binary', body: 'invalid' })
        }
        const file = path.replace(/^\/packs\/\w+\/v\d+\//, 'public/')
        await route.fulfill({ path: file })
      },
    )
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 440, height: 956 })
    await page.goto(server.resolvedUrls!.local[0])
    const canvas = page.locator('canvas')
    await expect(canvas).toBeVisible({ timeout: 35000 })
    const element = await canvas.elementHandle()
    const original = await canvas.boundingBox()
    const root = page.locator('html')
    const picker = page.getByLabel('Animation set')
    const buckets = () =>
      page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('prime50-pack-')))
    const image = page.locator('.exercise').filter({ hasText: 'Bodyweight Squat' }).locator('img')
    await page.getByRole('button', { name: 'Settings' }).click()
    expect(requests).toEqual([])
    await picker.selectOption('test')
    await expect.poll(() => requests.length).toBe(3)
    await expect(root).toHaveAttribute('data-theme', 'default')
    await expect(image).toHaveAttribute('src', defaultPack.posters.squat)
    allowModel()
    await expect(root).toHaveAttribute('data-theme', 'test')
    await expect(root).toHaveAttribute('data-persona', 'alias')
    await expect(root).toHaveCSS('--accent', '#224466')
    await expect(image).toHaveAttribute('src', /^blob:/)
    expect(await buckets()).toHaveLength(1)
    expect(requests.sort()).toEqual([
      '/packs/alias/v3/instructor.glb',
      '/packs/alias/v3/moves/squat.webp',
      '/packs/test/v2/studio.webp',
    ])
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible()
    expect(await canvas.boundingBox()).toEqual(original)
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      Reflect.deleteProperty(document, 'hidden')
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect(root).toHaveAttribute('data-theme', 'default')
    await expect(root).toHaveCSS('--accent', defaultPack.tokens.accent)
    await expect(image).toHaveAttribute('src', defaultPack.posters.squat)
    await expect.poll(buckets).toEqual([])
    expect(await canvas.evaluate((el, old) => el === old, element)).toBe(true)
    corrupt = true
    await page.getByRole('button', { name: 'Settings' }).click()
    await picker.selectOption('test')
    await expect(page.getByText('Couldn’t load that set. Using Default.')).toBeVisible()
    await expect(root).toHaveAttribute('data-theme', 'default')
    await expect.poll(buckets).toEqual([])
    await page.evaluate(async () => {
      await caches.open('prime50-pack-retired-v1')
    })
    await page.reload()
    await expect(root).toHaveAttribute('data-theme', 'default')
    await expect.poll(buckets).toEqual([])
    expect(await page.pageErrors()).toEqual([])
  } finally {
    await server.close()
  }
})
