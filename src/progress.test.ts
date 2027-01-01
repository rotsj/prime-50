import { describe, expect, it } from 'vitest'
import { finish, stats, type Entry } from './progress'
import { createSession, skip, tick } from './workout'

function date(day: number, hour = 12) {
  // March 10, 2025 is a Monday, following a US daylight-saving transition.
  return new Date(2025, 2, day, hour).getTime()
}

function entry(day: number, hour?: number): Entry {
  return { at: date(day, hour), ids: ['squat'], seconds: 60, xp: 20 }
}

describe('session rewards', () => {
  const initial = createSession({ selectedIds: ['a', 'b', 'c'], rounds: 1, workSec: 40, restSec: 20 }, 0)
  it('only credits completed work', () => {
    expect(finish(initial)).toBeNull()
    expect(finish(tick(initial, 44_999))).toBeNull()
    const partial = tick(initial, 50_000)
    expect(finish(partial, 50_000)).toEqual({ at: 50_000, ids: ['a'], seconds: 40, xp: 14 })
    const last = skip(tick(partial, 65_000), 75_000)
    expect(finish(tick(last, 115_000), 115_000)).toEqual({
      at: 115_000,
      ids: ['a', 'c'],
      seconds: 80,
      xp: 27,
    })
  })

  it('awards nothing when the final work phase is skipped with no earlier completion', () => {
    const done = [0, 1, 2, 3].reduce((s, now) => skip(s, now), initial)
    expect(done.phase).toBe('done')
    expect(finish(done)).toBeNull()
  })
})

describe('daily streaks and weekly sessions', () => {
  it('starts on level one with no previous activity', () => {
    expect(stats([])).toEqual({
      streak: 0,
      bestStreak: 0,
      weekCount: 0,
      weekDays: Array(7).fill(false),
      xp: 0,
      level: 1,
      seconds: 0,
    })
  })

  it('counts multiple sessions toward a weekly goal but only once toward streaks', () => {
    const history = [entry(11), entry(8), entry(9), entry(10, 21), entry(10, 9)]
    expect(stats(history, date(11))).toEqual({
      streak: 4,
      bestStreak: 4,
      weekCount: 3,
      weekDays: [true, true, false, false, false, false, false],
      xp: 100,
      level: 2,
      seconds: 300,
    })
  })

  it('keeps yesterday’s streak through today and resets after a missed day', () => {
    const history = [entry(10), entry(11), entry(12)]
    expect(stats(history, date(13, 23)).streak).toBe(3)
    expect(stats(history, date(14, 0))).toMatchObject({ streak: 0, bestStreak: 3 })
    expect(stats([...history, entry(14)], date(14))).toMatchObject({ streak: 1, bestStreak: 3 })
  })

  it('rolls weeks over on Monday at local midnight and disregards future days', () => {
    const history = [entry(9, 23), entry(10, 3), entry(12)]
    expect(stats(history, date(9, 23))).toMatchObject({
      weekDays: [false, false, false, false, false, false, true],
      xp: 20,
      weekCount: 1,
    })
    expect(stats(history, date(10, 4))).toMatchObject({
      weekDays: [true, false, false, false, false, false, false],
      streak: 2,
      weekCount: 1,
    })
  })
})
