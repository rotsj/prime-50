export type Plan = {
  selectedIds: string[]
  rounds: number
  workSec: number
  restSec: number
}

export const presets = [
  { workSec: 30, restSec: 15 },
  { workSec: 40, restSec: 20 },
  { workSec: 45, restSec: 15 },
]

export const PREPARE_SEC = 5

export function isPlan(value: unknown): value is Plan {
  if (!value || typeof value !== 'object') return false
  const p = value as Plan
  return (
    Array.isArray(p.selectedIds) &&
    p.selectedIds.length >= 1 &&
    p.selectedIds.length <= 10 &&
    p.selectedIds.every((id) => typeof id === 'string' && id.length > 0) &&
    Number.isInteger(p.rounds) &&
    p.rounds >= 1 &&
    p.rounds <= 5 &&
    Number.isInteger(p.workSec) &&
    p.workSec >= 1 &&
    p.workSec <= 600 &&
    Number.isInteger(p.restSec) &&
    p.restSec >= 0 &&
    p.restSec <= 300
  )
}

/** Seconds from the first work cue to the end of the last exercise. */
export function duration(plan: Plan): number {
  const count = plan.rounds * plan.selectedIds.length
  return count * plan.workSec + Math.max(0, count - 1) * plan.restSec
}

type Phase = 'prepare' | 'work' | 'rest' | 'done'

export type Session = {
  plan: Plan
  phase: Phase
  /** Zero-based index across all rounds. During rest, points to the preceding work. */
  index: number
  id: string
  nextId: string | null
  round: number
  remaining: number
  fraction: number
  paused: boolean
  completed: number
  completedIds: string[]
  remainingMs: number
  updatedAt: number
}

function phaseSeconds(plan: Plan, phase: Phase) {
  switch (phase) {
    case 'prepare':
      return PREPARE_SEC
    case 'work':
      return plan.workSec
    case 'rest':
      return plan.restSec
    case 'done':
      return 0
  }
}

function enter(
  plan: Plan,
  phase: Phase,
  index: number,
  completedIds: string[],
  updatedAt: number,
  paused: boolean,
): Session {
  const { selectedIds, rounds } = plan
  const n = selectedIds.length
  const remaining = phaseSeconds(plan, phase)
  return {
    plan,
    phase,
    index,
    id: selectedIds[index % n]!,
    nextId: index + 1 < rounds * n ? selectedIds[(index + 1) % n]! : null,
    round: Math.floor(index / n) + 1,
    remaining,
    fraction: remaining ? 1 : 0,
    paused: phase !== 'done' && paused,
    completed: completedIds.length,
    completedIds,
    remainingMs: remaining * 1000,
    updatedAt,
  }
}

export function createSession(plan: Plan, now = Date.now()): Session {
  if (!isPlan(plan)) throw new RangeError('Invalid workout plan')
  return enter({ ...plan, selectedIds: [...plan.selectedIds] }, 'prepare', 0, [], now, false)
}

function advance(s: Session, skipped: boolean): Session {
  const { plan, phase, index, updatedAt, paused } = s
  const earned = phase === 'work' && !skipped
  const completed = earned ? [...s.completedIds, s.id] : s.completedIds
  if (phase === 'prepare') return enter(plan, 'work', index, completed, updatedAt, paused)
  if (!s.nextId) return enter(plan, 'done', index, completed, updatedAt, false)
  if (earned && plan.restSec) return enter(plan, 'rest', index, completed, updatedAt, paused)
  return enter(plan, 'work', index + 1, completed, updatedAt, paused)
}

/** Consume actual elapsed time, including overshoot across delayed animation frames. */
export function tick(s: Session, now = Date.now()): Session {
  if (s.paused || s.phase === 'done' || now <= s.updatedAt) return s
  let elapsed = now - s.updatedAt
  while (elapsed >= s.remainingMs) {
    elapsed -= s.remainingMs
    s = advance(s, false)
    if (s.phase === 'done') return { ...s, updatedAt: now }
  }
  const remainingMs = s.remainingMs - elapsed
  return {
    ...s,
    updatedAt: now,
    remainingMs,
    remaining: Math.ceil(remainingMs / 1000),
    fraction: remainingMs / (1000 * phaseSeconds(s.plan, s.phase)),
  }
}

export function togglePause(s: Session, now = Date.now()): Session {
  const current = tick(s, now)
  if (current.phase === 'done') return current
  return { ...current, paused: !current.paused, updatedAt: now }
}

export function skip(s: Session, now = Date.now()): Session {
  const current = tick(s, now)
  // Ignore a stale tap if the displayed interval just expired.
  if (current.phase === 'done' || current.index !== s.index || current.phase !== s.phase) return current
  return advance({ ...current, updatedAt: now }, true)
}
