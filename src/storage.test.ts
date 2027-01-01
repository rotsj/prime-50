import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { load, save, STORAGE_KEY, type Settings } from './storage'

const plan = { selectedIds: ['squat'], rounds: 2, workSec: 40, restSec: 20 }
const ids = ['squat', 'plank']
const entry = { at: Date.now(), ids: ['squat'], seconds: 150, xp: 50 }

describe('local progress', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('round-trips an earned outfit, shoes, routine, goal and mute setting', () => {
    const settings: Settings = {
      plan: { ...plan, selectedIds: ['plank', 'squat'] },
      history: [entry],
      outfit: 'turquoise',
      shoes: 'white',
      goal: 5,
      sound: false,
      favorites: ['squat'],
      equippedByTheme: { default: { outfit: 'turquoise', shoes: 'white' } },
    }
    expect(save(settings)).toBe(true)
    expect(load(plan, ids)).toEqual(settings)
  })

  it('falls back to usable defaults for a missing, invalid or blocked store', () => {
    const defaults = {
      plan,
      goal: 3,
      history: [],
      outfit: 'orange',
      shoes: 'orange',
      sound: true,
      favorites: [],
      equippedByTheme: { default: { outfit: 'orange', shoes: 'orange' } },
    }
    expect(load(plan, ids)).toEqual(defaults)
    for (const raw of ['{', 'null', '[]', '{"goal":0,"sound":1,"history":1}']) {
      store.set(STORAGE_KEY, raw)
      expect(load(plan, ids)).toEqual(defaults)
    }
    vi.stubGlobal('localStorage', undefined)
    expect(load(plan, ids)).toEqual(defaults)
    expect(save(defaults)).toBe(false)
  })

  it('keeps valid history when a move is retired or a history record is malformed', () => {
    const valid = { ...entry, ids: ['retired'] }
    store.set(
      STORAGE_KEY,
      JSON.stringify({
        plan: { ...plan, selectedIds: ['retired'] },
        history: [null, {}, { ...entry, xp: -1 }, valid],
        outfit: 'blue',
        shoes: 'white',
        goal: 8,
        sound: false,
        favorites: ['squat'],
      }),
    )
    expect(load(plan, ids)).toEqual({
      plan,
      goal: 3,
      history: [valid],
      outfit: 'orange',
      shoes: 'white',
      sound: false,
      favorites: ['squat'],
      equippedByTheme: { default: { outfit: 'orange', shoes: 'white' } },
    })
  })

  it('rejects locked cosmetics and reports quota failures without discarding existing data', () => {
    const original = load(plan, ids)
    save({ ...original, outfit: 'violet', shoes: 'lime' })
    expect(load(plan, ids)).toEqual(original)
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new Error('QuotaExceededError')
    })
    expect(save({ ...original, goal: 6 })).toBe(false)
    expect(load(plan, ids)).toEqual(original)
  })
})
