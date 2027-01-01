import { readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { test, expect } from '@playwright/test'
import { defaultPack } from '../src/packs/registry'

function deployedFiles() {
  return readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const file = join(entry.parentPath, entry.name)
      return { path: '/' + relative('dist', file).split(sep).join('/'), size: statSync(file).size }
    })
}

const posters = Object.values(defaultPack.posters)

test('all deployments fit Pages limits and the initial app stays within 6 MiB', () => {
  const files = deployedFiles()
  expect(files.length).toBeLessThanOrEqual(20_000)
  let initial = 0
  for (const { path, size } of files) {
    expect(size, path).toBeGreaterThan(0)
    expect(size, path).toBeLessThanOrEqual(25 * 1024 ** 2)
    if (!path.startsWith('/packs/') && path !== '/_headers') initial += size
  }
  expect(initial).toBeLessThanOrEqual(6 * 1024 ** 2)
})

test('activation refreshes only the shell and default pack, preserving downloaded packs', async ({
  page,
}) => {
  // Start on a same-origin resource that does not register the worker itself.
  await page.goto('/NOTICE.txt')
  const result = await page.evaluate(async () => {
    await caches.open('prime50-0123456789abcdef')
    await caches.open('prime50-core-0123456789abcdef')
    const downloaded = 'prime50-pack-example-v1'
    const asset = '/packs/example/v1/model.glb'
    await (await caches.open(downloaded)).put(asset, new Response('downloaded'))
    await navigator.serviceWorker.register('/sw.js')
    const { active } = await navigator.serviceWorker.ready
    if (active && active.state !== 'activated') {
      await new Promise<void>((resolve) =>
        active.addEventListener('statechange', () => resolve(), { once: true }),
      )
    }
    const names = await caches.keys()
    const core = names.filter((name) => name.startsWith('prime50-core-'))
    const paths =
      core.length === 1 ? (await (await caches.open(core[0])).keys()).map((r) => new URL(r.url).pathname) : []
    const retained = await caches.match(asset, { cacheName: downloaded })
    return { names, core, paths, downloaded: await retained?.text() }
  })
  expect(result.names).not.toContain('prime50-0123456789abcdef')
  expect(result.names).not.toContain('prime50-core-0123456789abcdef')
  expect(result.downloaded).toBe('downloaded')
  expect(result.core).toHaveLength(1)
  expect(result.paths).toEqual(
    expect.arrayContaining(['/', defaultPack.model, defaultPack.studio, ...posters]),
  )
  expect(result.paths.some((path) => path.startsWith('/packs/'))).toBe(false)
  const expected = deployedFiles()
    .map(({ path }) => path)
    .filter((path) => !path.startsWith('/packs/') && path !== '/sw.js' && path !== '/_headers')
    .map((path) => (path === '/index.html' ? '/' : path))
  expect(result.paths.sort()).toEqual(expected.sort())
})

test('the install manifest is valid and all app icons and exercise posters are served', async ({
  request,
}) => {
  const response = await request.get('/manifest.webmanifest')
  expect(response.ok()).toBe(true)
  const manifest = await response.json()
  expect(manifest).toMatchObject({ start_url: '/', display: 'standalone' })
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ sizes: '192x192' }),
      expect.objectContaining({ sizes: '512x512' }),
    ]),
  )
  const paths = [
    '/apple-touch-icon.png',
    ...manifest.icons.map((icon: { src: string }) => icon.src),
    ...posters,
  ]
  for (const path of paths) {
    const image = await request.get(path)
    expect(image.ok(), path).toBe(true)
    expect(image.headers()['content-type'], path).toMatch(/^image\//)
  }
})
