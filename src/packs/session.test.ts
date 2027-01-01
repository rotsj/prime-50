import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultPack, definePack, optionalAssets, packs, resolvePack, type Pack } from './registry'
import { createPackSession, watchForeground } from './session'
import type { PreparedPack } from './assets'

const first = definePack({
  themeId: 'test',
  name: 'Test',
  version: 2,
  persona: { personaId: 'fixture', version: 3, model: 'model.glb', posters: { squat: 'moves/squat.webp' } },
  tokens: { accent: '#abc' },
})
const second = definePack({ themeId: 'other', name: 'Other', version: 1, sound: { goHz: 660 } })
const registry = [defaultPack, first, second]

beforeEach(() => {
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  vi.stubGlobal('window', new EventTarget())
})
afterEach(() => vi.unstubAllGlobals())

it('keeps the built-in set complete and falls back by ID or by missing asset', () => {
  expect(packs[0]).toBe(defaultPack)
  expect(new Set(packs.map((p) => p.themeId)).size).toBe(packs.length)
  expect(resolvePack('unknown')).toBe(defaultPack)
  expect(optionalAssets(defaultPack)).toEqual([])
  expect(optionalAssets(first)).toEqual(['/packs/fixture/v3/model.glb', '/packs/fixture/v3/moves/squat.webp'])
  expect(first.posters.plank).toBe(defaultPack.posters.plank)
  expect(first.tokens.panel).toBe(defaultPack.tokens.panel)
  expect(first.tokens.accent).toBe('#abc')
  expect(second.personaId).toBe(defaultPack.personaId)
  expect(second.sound).toEqual({ goHz: 660, tickHz: defaultPack.sound.tickHz })
  expect(optionalAssets(second)).toEqual([])
})

it('requires versioned local paths under the declared pack directory', () => {
  const pack = { themeId: 'test', name: 'Test', version: 1 }
  for (const studio of ['../test.webp', '//example.org/file', '/studio.webp', 'a/%2e%2e/b']) {
    expect(() => definePack({ ...pack, studio })).toThrow()
  }
  expect(() => definePack({ ...pack, version: 0 })).toThrow()
  expect(() => definePack({ ...pack, themeId: 'default' })).toThrow()
  expect(definePack({ ...pack, studio: 'room.webp' }).studio).toBe('/packs/test/v1/room.webp')
})

function ready(pack: Pack) {
  return { pack, instructor: { activate: vi.fn(), restore: vi.fn() }, dispose: vi.fn() }
}

it('keeps the current set until the replacement is ready and retires only the old resources', async () => {
  const current = ready(first)
  const next = { pack: second, dispose: vi.fn() }
  const prepare = vi.fn().mockResolvedValueOnce(current).mockResolvedValueOnce(next)
  const session = createPackSession(registry, prepare)
  const selecting = session.select(first.themeId)
  expect(session.read()).toEqual({ pack: defaultPack, pending: first.themeId })
  expect(current.instructor.activate).not.toHaveBeenCalled()
  await selecting
  expect(session.read().pack).toBe(first)
  await session.select(first.themeId)
  expect(prepare).toHaveBeenCalledTimes(1)
  const replacing = session.select(second.themeId)
  expect(session.read().pack).toBe(first)
  expect(current.dispose).not.toHaveBeenCalled()
  await replacing
  expect(current.instructor.restore).toHaveBeenCalledOnce()
  expect(current.dispose).toHaveBeenCalledOnce()
  expect(session.read().pack).toBe(second)
  await session.select('retired')
  expect(session.read().pack).toBe(defaultPack)
  expect(next.dispose).toHaveBeenCalledOnce()
})

it('never commits a late result after a newer selection or a background event', async () => {
  for (const reason of ['hidden', 'replaced']) {
    let finish!: (pack: PreparedPack) => void
    const late = ready(first)
    const prepare = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<PreparedPack>((resolve) => {
            finish = resolve
          }),
      )
      .mockResolvedValueOnce(ready(second))
    const session = createPackSession(registry, prepare)
    const stop = watchForeground(session.reset)
    const waiting = session.select(first.themeId)
    if (reason === 'hidden') document.dispatchEvent(new Event('visibilitychange'))
    else await session.select(second.themeId)
    expect(prepare.mock.calls[0][1].aborted).toBe(true)
    finish(late)
    await waiting
    expect(late.dispose).toHaveBeenCalledOnce()
    expect(late.instructor.activate).not.toHaveBeenCalled()
    expect(session.read().pack).toBe(reason === 'hidden' ? defaultPack : second)
    stop()
  }
})

it('drops temporary sets on hide, pagehide and bfcache restore, but keeps them across focus changes', async () => {
  for (const event of ['visibilitychange', 'pagehide', 'pageshow']) {
    const temporary = ready(first)
    const session = createPackSession(registry, async () => temporary)
    const stop = watchForeground(session.reset)
    await session.select(first.themeId)
    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('focus'))
    expect(session.read().pack).toBe(first)
    const target = event === 'visibilitychange' ? document : window
    target.dispatchEvent(Object.assign(new Event(event), { persisted: true }))
    expect(session.read().pack).toBe(defaultPack)
    expect(temporary.instructor.restore).toHaveBeenCalledOnce()
    expect(temporary.dispose).toHaveBeenCalledOnce()
    stop()
  }
})

it('rejects a selection while hidden and recovers from storage or decoding failure', async () => {
  const prepare = vi.fn().mockRejectedValue(new Error('quota'))
  const session = createPackSession(registry, prepare)
  Object.assign(document, { hidden: true })
  await session.select(first.themeId)
  expect(prepare).not.toHaveBeenCalled()
  Object.assign(document, { hidden: false })
  await session.select(first.themeId)
  expect(session.read()).toEqual({ pack: defaultPack, failed: true })
  session.reset()
  expect(session.read().failed).toBeFalsy()
})
