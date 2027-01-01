import type { Session } from './workout'

export type Entry = {
  at: number
  /** One ID per completed work interval, including repeated rounds. */
  ids: string[]
  seconds: number
  xp: number
}

export const XP_PER_LEVEL = 100

export const outfits = [
  { id: 'orange', name: 'Citrus', leggings: '#40404d', tank: false, color: '#ff711c', xp: 0 },
  { id: 'turquoise', name: 'Lagoon', leggings: '#193e47', tank: true, color: '#0ca89d', xp: 50 },
  { id: 'violet', name: 'Iris', leggings: '#36204c', tank: false, color: '#9759ef', xp: 150 },
  { id: 'blue', name: 'Cobalt', leggings: '#202540', tank: true, color: '#2962ef', xp: 300 },
]

export const shoes = [
  { id: 'orange', name: 'Citrus', color: '#ff711c', xp: 0 },
  { id: 'white', name: 'Cloud', color: '#faf9f5', xp: 20 },
  { id: 'slate', name: 'Slate', color: '#40485a', xp: 100 },
  { id: 'lime', name: 'Volt', color: '#c4ed40', xp: 200 },
]

/** Only full work intervals earn XP. Rest and skipped intervals do not count. */
export function finish(session: Session, now = Date.now()): Entry | null {
  if (!session.completed) return null
  const seconds = session.completed * session.plan.workSec
  return { at: now, ids: [...session.completedIds], seconds, xp: Math.ceil(seconds / 3) }
}

// Convert the local calendar date to a day number. Two local midnights can be
// 23 or 25 hours apart when clocks change.
function dayNumber(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
}

export function stats(history: readonly Entry[], now = Date.now()) {
  const date = new Date(now)
  const today = dayNumber(date)
  const monday = today - ((date.getDay() + 6) % 7)
  const weekDays = Array<boolean>(7).fill(false)
  const days = new Set<number>()
  let weekCount = 0
  let xp = 0
  let seconds = 0
  for (const entry of history) {
    const day = dayNumber(new Date(entry.at))
    if (day > today) continue
    days.add(day)
    xp += entry.xp
    seconds += entry.seconds
    if (day >= monday) {
      weekDays[day - monday] = true
      weekCount++
    }
  }

  let streak = 0
  let bestStreak = 0
  let previous = -Infinity
  for (const day of [...days].sort((a, b) => a - b)) {
    streak = day === previous + 1 ? streak + 1 : 1
    bestStreak = Math.max(bestStreak, streak)
    previous = day
  }
  if (previous < today - 1) streak = 0
  return { streak, bestStreak, weekCount, weekDays, xp, level: 1 + Math.floor(xp / XP_PER_LEVEL), seconds }
}
