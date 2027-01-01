import { expect, it, vi } from 'vitest'
import { offlineSnapshot } from './offline-snapshot'

const template = 'prime50-core-__VERSION__ __FILES__'
const asset = (path: string, content = path) => ({
  path,
  size: Buffer.byteLength(content),
  read: () => Buffer.from(content),
})

it('only versions and precaches the app shell and default assets', () => {
  const base = [asset('/index.html'), asset('/instructor.glb'), asset('/moves/lunge.webp')]
  const expected = offlineSnapshot(template, base)
  const read = vi.fn(() => Buffer.from('unused'))
  const extra = [
    { path: '/packs/coach/v1/instructor.glb', size: 12 * 1024 ** 2, read },
    asset('/packs/coach/v1/moves/lunge.webp'),
    asset('/packs/coach/v2/studio.webp'),
    asset('/_headers'),
    asset('/sw.js'),
  ]
  expect(offlineSnapshot(template, [...extra, ...base.toReversed()])).toEqual(expected)
  expect(read).not.toHaveBeenCalled()
  expect(expected).toContain('/instructor.glb')
  expect(expected).toContain('/moves/lunge.webp')
  expect(offlineSnapshot(template, base.with(1, asset('/instructor.glb', 'new')))).not.toBe(expected)
  expect(offlineSnapshot(template + ' updated', base)).not.toBe(expected)
})

it('keeps global Pages limits even for assets outside the initial payload', () => {
  const pack = asset('/packs/coach/v1/instructor.glb')
  expect(() => offlineSnapshot(template, [{ ...pack, size: 25 * 1024 ** 2 + 1 }])).toThrow(/file limit/)
  expect(() => offlineSnapshot(template, Array(20_000).fill(pack))).toThrow(/file count/)
  expect(() => offlineSnapshot(template, [{ ...asset('/instructor.glb'), size: 6 * 1024 ** 2 }])).toThrow(
    /6 MiB/,
  )
})
