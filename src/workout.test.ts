import { describe, expect, it } from 'vitest'
import {
  createSession,
  duration,
  isPlan,
  PREPARE_SEC,
  presets,
  skip,
  tick,
  togglePause,
  type Plan,
} from './workout'

const circuit: Plan = { selectedIds: ['lunge', 'squat'], rounds: 2, workSec: 30, restSec: 15 }
const ready = PREPARE_SEC * 1000

describe('plans', () => {
  it('counts rest between rounds but excludes setup and final rest', () => {
    expect(duration(circuit)).toBe(165)
    expect(duration({ ...circuit, selectedIds: [] })).toBe(0)
    expect(duration({ ...circuit, selectedIds: ['lunge'], rounds: 1 })).toBe(30)
    expect(duration({ ...circuit, restSec: 0 })).toBe(120)
  })

  it('rejects plans that could produce invalid or unbounded timers', () => {
    for (const fields of [
      { selectedIds: [] },
      { selectedIds: [''] },
      { selectedIds: Array(11).fill('squat') },
      { rounds: 0 },
      { rounds: 6 },
      { workSec: NaN },
      { workSec: 0 },
      { workSec: 601 },
      { workSec: 0.1 },
      { restSec: -1 },
      { restSec: 301 },
      { restSec: Infinity },
    ]) {
      expect(() => createSession({ ...circuit, ...fields })).toThrow(RangeError)
    }
    for (const value of [null, 1, {}, { ...circuit, selectedIds: [1] }]) expect(isPlan(value)).toBe(false)
  })

  it('freezes the configuration at start without mutating the builder', () => {
    const plan = { ...circuit, selectedIds: ['a', 'b'] }
    const session = createSession(plan)
    plan.selectedIds.reverse()
    plan.workSec++
    expect(session.plan).toEqual({ ...circuit, selectedIds: ['a', 'b'] })
  })
})

describe('guided session', () => {
  const start = createSession(circuit, 0)
  it('prepares once and shows the right move, round, and next move during every phase', () => {
    expect(start).toMatchObject({
      phase: 'prepare',
      remaining: 5,
      fraction: 1,
      index: 0,
      round: 1,
      id: 'lunge',
      nextId: 'squat',
    })
    expect(tick(start, ready - 1)).toMatchObject({ remaining: 1, phase: 'prepare' })
    const work = tick(start, ready)
    expect(work).toMatchObject({ phase: 'work', remaining: 30, fraction: 1, completed: 0 })
    expect(tick(work, ready + 15_000)).toMatchObject({ remaining: 15, fraction: 0.5 })
    const rest = tick(work, ready + 30_000)
    expect(rest).toMatchObject({ phase: 'rest', remaining: 15, completed: 1, nextId: 'squat', id: 'lunge' })
    const second = tick(rest, ready + 45_000)
    expect(second).toMatchObject({ phase: 'work', index: 1, round: 1, id: 'squat', nextId: 'lunge' })
    const last = tick(second, ready + 135_000)
    expect(last).toMatchObject({ phase: 'work', index: 3, round: 2, id: 'squat', nextId: null, completed: 3 })
    const done = tick(last, ready + 165_000)
    expect(done).toMatchObject({
      phase: 'done',
      remaining: 0,
      fraction: 0,
      paused: false,
      completedIds: ['lunge', 'squat', 'lunge', 'squat'],
    })
    expect(tick(done)).toBe(done)
    expect(togglePause(done)).toBe(done)
    expect(skip(done)).toBe(done)
  })

  it.each([...presets, { workSec: 1, restSec: 0 }, { workSec: 600, restSec: 300 }])(
    'catches up from delayed frames without cumulative drift at $workSec/$restSec',
    (interval) => {
      const plan = { ...interval, rounds: 5, selectedIds: Array.from({ length: 10 }, (_, n) => String(n)) }
      const initial = createSession(plan, 0)
      const end = ready + duration(plan) * 1000
      let session = initial
      for (let time = 0; time < end; time += 12_345) session = tick(session, time)
      expect(tick(session, end - 1)).toMatchObject({ phase: 'work', completed: 49, remainingMs: 1 })
      expect(tick(session, end)).toEqual(tick(initial, end))
      expect(tick(session, end)).toMatchObject({ phase: 'done', completed: 50 })
    },
  )

  it('preserves fractional seconds while paused, including skips while paused', () => {
    const paused = togglePause(start, ready + 12_345)
    expect(paused).toMatchObject({ phase: 'work', paused: true, remaining: 18, remainingMs: 17_655 })
    expect(tick(paused, 100_000)).toBe(paused)
    const resumed = togglePause(paused, 100_000)
    expect(tick(resumed, 117_654).phase).toBe('work')
    expect(tick(resumed, 117_655).phase).toBe('rest')
    expect(skip(paused, 200_000)).toMatchObject({ paused: true, id: 'squat', remaining: 30, completed: 0 })
  })

  it('skips setup, work and rest without counting partial or skipped intervals', () => {
    const work = skip(start, 0)
    expect(work.phase).toBe('work')
    const second = skip(work, 29_999)
    expect(second).toMatchObject({ id: 'squat', remaining: 30, completed: 0 })
    const rest = tick(second, 59_999)
    const next = skip(rest, 60_000)
    expect(next).toMatchObject({ phase: 'work', round: 2, remaining: 30, completedIds: ['squat'] })
    expect(skip(skip(next, 60_100), 60_200)).toMatchObject({ phase: 'done', completedIds: ['squat'] })
  })

  it('ignores a stale skip at an interval boundary and backwards clock ticks', () => {
    const rest = skip(tick(start, ready), ready + 30_001)
    expect(rest).toMatchObject({ phase: 'rest', completed: 1 })
    expect(tick(rest, 1)).toBe(rest)
  })
})
