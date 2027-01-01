import { expect, test, type Page } from '@playwright/test'
import { exercises } from '../src/exercises'
import { defaultPack, packs } from '../src/packs/registry'
import { STORAGE_KEY } from '../src/storage'

const portrait = { width: 440, height: 956 }
const landscape = { width: 956, height: 440 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const card = (page: Page, name: string) =>
  page.getByRole('button').filter({ has: page.getByText(name, { exact: true }) })

test.use({
  viewport: portrait,
  deviceScaleFactor: 1,
  hasTouch: true,
  isMobile: true,
  reducedMotion: 'reduce',
})

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
})

async function expectDefault(page: Page) {
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-theme', defaultPack.themeId)
  await expect(root).toHaveAttribute('data-persona', defaultPack.personaId)
  await expect(root).toHaveCSS('--accent', defaultPack.tokens.accent)
  await expect(page.getByRole('region', { name: 'Instructor' })).toHaveCSS(
    'background-image',
    'url("' + new URL(defaultPack.studio, page.url()).href + '")',
  )
  await expect(page.locator('canvas')).toBeVisible({ timeout: 35_000 })
}

function packAssets(urls: string[]) {
  const assets = urls.filter((url) => {
    const path = new URL(url).pathname
    if (/^\/(apple-touch-icon|icon-192|icon-512)\.png$/.test(path)) return false
    return path.startsWith('/packs/') || /\.(glb|gltf|webp|png|jpe?g|avif|ktx2|hdr|exr|webm|mp4)$/i.test(path)
  })
  return [...new Set(assets)].sort()
}

test('default visuals survive stale preferences, app suspension and an offline restart', async ({
  page,
  context,
}) => {
  const requests: string[] = []
  context.on('request', (request) => requests.push(request.url()))
  // Simulate obsolete preferences at each boot without reseeding any training data.
  await page.addInitScript((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    const stale = { themeId: 'retired', personaId: 'obsolete' }
    localStorage.setItem(key, JSON.stringify({ ...saved, ...stale }))
    sessionStorage.setItem(key, JSON.stringify(stale))
  }, STORAGE_KEY)
  await page.goto('/')
  await expectDefault(page)
  await button(page, 'Settings').tap()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  if (packs.length === 1) await expect(page.getByLabel('Animation set')).toHaveCount(0)
  await button(page, 'Close').tap()
  await button(page, 'Bookmark exercise').tap()
  await card(page, exercises[1].name).tap()
  await button(page, 'Add to workout').tap()
  await button(page, '30 / 15').tap()
  await button(page, 'Start workout').tap()
  await expect(button(page, 'Pause')).toBeVisible()
  await expectDefault(page)

  // Simulate the iOS visibility cycle separately from a back/forward cache restore.
  await page.evaluate(() => {
    Object.defineProperties(document, {
      hidden: { value: true, configurable: true },
      visibilityState: { value: 'hidden', configurable: true },
    })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(button(page, 'Resume')).toBeVisible()
  const remaining = await page.getByRole('timer').innerText()
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden')
    Reflect.deleteProperty(document, 'visibilityState')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expectDefault(page)
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await expectDefault(page)
  await expect(button(page, 'Resume')).toBeVisible()
  await expect(page.getByRole('timer')).toHaveText(remaining)
  await expect(page.getByText('Round 1 / 2 · Exercise 1 / 2')).toBeVisible()

  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const cached = await page.evaluate(async () => {
    const entries = await Promise.all(
      (await caches.keys()).map(async (key) => (await caches.open(key)).keys()),
    )
    return entries.flat().map((request) => request.url)
  })
  const expected = [defaultPack.model, defaultPack.studio, ...Object.values(defaultPack.posters)]
    .map((path) => new URL(path, page.url()).href)
    .sort()
  expect(packAssets(cached)).toEqual(expected)

  await context.setOffline(true)
  const navigation = await page.reload()
  expect(navigation?.fromServiceWorker()).toBe(true)
  await expectDefault(page)
  await expect(button(page, 'Remove bookmark')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Workouts').tap()
  await expect(button(page, 'Move ' + exercises[1].name + ' up')).toBeEnabled()
  await expect(button(page, '30 / 15')).toHaveAttribute('aria-pressed', 'true')
  expect(packAssets(requests)).toEqual(expected)
})

async function checkStudio(page: Page, { width, height }: typeof portrait, usesVideo: boolean) {
  const angles = ['Side', 'Front', '3/4']
  if (usesVideo) {
    const video = page.locator('.viewport video')
    await expect(video).toHaveCSS('width', width + 'px')
    await expect(video).toHaveCSS('height', height + 'px')
    await expect(video).toHaveJSProperty('paused', true)
    for (const angle of angles) await expect(button(page, angle)).toHaveCount(0)
  } else {
    const canvas = page.locator('canvas')
    await expect(canvas).toHaveJSProperty('width', width)
    await expect(canvas).toHaveJSProperty('height', height)
    await expect(button(page, '3/4')).toHaveAttribute('aria-pressed', 'true')
  }
  const labels = ['Close full screen', ...(usesVideo ? [] : angles), 'Play preview', 'Slow motion']
  const controls = await Promise.all(
    labels.map(async (label) => {
      const control = button(page, label)
      await expect(control).toBeInViewport({ ratio: 0.99 })
      return (await control.boundingBox())!
    }),
  )
  const [close, ...bottom] = controls
  expect(close.x).toBeGreaterThan(width * 0.8)
  expect(close.y).toBeLessThan(height * 0.2)
  for (const [i, box] of bottom.entries()) {
    expect(box.y).toBeGreaterThan(height * 0.8)
    if (i) expect(box.x).toBeGreaterThanOrEqual(bottom[i - 1].x + bottom[i - 1].width)
  }
  return controls
}

for (const pack of packs) {
  test(pack.name + ' preserves framing, controls and reduced motion across rotations', async ({ page }) => {
    if (pack.themeId !== defaultPack.themeId) {
      await page.addInitScript(() => localStorage.setItem('prime50.nsfw', '1'))
    }
    await page.goto('/')
    await expectDefault(page)
    if (pack.themeId !== defaultPack.themeId) {
      await button(page, 'Settings').tap()
      await page.getByLabel('Animation set').selectOption(pack.themeId)
      await expect(page.locator('html')).toHaveAttribute('data-theme', pack.themeId, { timeout: 35000 })
      await expect(page.locator('html')).toHaveAttribute('data-persona', pack.personaId)
      await button(page, 'Close').tap()
    }
    await button(page, 'Full screen').tap()
    const usesVideo = Boolean(pack.videos?.[exercises[0].id])
    if (!usesVideo) await button(page, '3/4').tap()
    const controls = await checkStudio(page, portrait, usesVideo)
    // Compare just the paused instructor, away from the controls and live badge.
    const clip = { x: 70, y: 310, width: 300, height: 360 }
    const frame = await page.screenshot({ clip })
    await page.setViewportSize(landscape)
    await checkStudio(page, landscape, usesVideo)
    await page.setViewportSize(portrait)
    expect(await checkStudio(page, portrait, usesVideo)).toEqual(controls)
    await expect.poll(async () => frame.equals(await page.screenshot({ clip }))).toBe(true)
    await button(page, 'Close full screen').tap()

    const cameras = { side: 'Side', front: 'Front', threeQuarter: '3/4' }
    // Change the exercise each time to trigger its camera preset.
    for (const move of [...exercises.slice(1), exercises[0]]) {
      const tile = card(page, move.name)
      const poster = pack.posters[move.id]
      await expect(tile.locator('img')).toHaveAttribute(
        'src',
        poster.startsWith('/packs/') ? /^blob:/ : poster,
      )
      await tile.press('Enter')
      await expect(page.getByRole('img', { name: move.name + ' demonstration.' })).toBeVisible()
      if (!pack.videos?.[move.id]) {
        await expect(button(page, cameras[move.cameraPreset])).toHaveAttribute('aria-pressed', 'true')
      }
      await expect(button(page, 'Play preview')).toBeVisible()
    }
  })
}
