import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import { exercises } from '../src/exercises'

test('the offline snapshot fits the static hosting and mobile payload budgets', () => {
  const files = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((file) => file.isFile())
  expect(files.length).toBeLessThanOrEqual(20_000)
  let total = 0
  for (const file of files) {
    const path = join(file.parentPath, file.name)
    const { size } = statSync(path)
    expect(size, path).toBeGreaterThan(0)
    expect(size, path).toBeLessThanOrEqual(25 * 1024 ** 2)
    total += size
  }
  expect(total).toBeLessThanOrEqual(6 * 1024 ** 2)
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
    ...exercises.map((move) => '/moves/' + move.id + '.webp'),
  ]
  for (const path of paths) {
    const image = await request.get(path)
    expect(image.ok(), path).toBe(true)
    expect(image.headers()['content-type'], path).toMatch(/^image\//)
  }
})
