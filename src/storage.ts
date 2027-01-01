import { outfits, shoes, stats, type Entry } from './progress'
import { isPlan, type Plan } from './workout'

export type Settings = {
  plan: Plan
  goal: number
  history: Entry[]
  outfit: string // legacy, kept for migration
  shoes: string // legacy
  sound: boolean
  favorites: string[]
  equippedByTheme: Record<string, Record<string, string>>
}

export const STORAGE_KEY = 'prime50.v1'

function isEntry(value: unknown): value is Entry {
  if (!value || typeof value !== 'object') return false
  const e = value as Entry
  return (
    Number.isSafeInteger(e.at) &&
    Number.isFinite(new Date(e.at).getTime()) &&
    Array.isArray(e.ids) &&
    e.ids.length > 0 &&
    e.ids.length <= 50 &&
    e.ids.every((id) => typeof id === 'string' && id.length > 0) &&
    Number.isSafeInteger(e.seconds) &&
    e.seconds > 0 &&
    Number.isSafeInteger(e.xp) &&
    e.xp >= 0
  )
}

/** Restore independent fields so a retired exercise cannot erase training history. */
export function load(defaultPlan: Plan, validIds: readonly string[]): Settings {
  let data: Partial<Settings> = {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) data = JSON.parse(raw) ?? {}
  } catch {
    // Private browsing may disable storage, and a previous write may be corrupt.
  }
  const history = Array.isArray(data.history) ? data.history.filter(isEntry) : []
  const { xp } = stats(history)
  const plan = data.plan
  const goal = data.goal

  // Migrate legacy outfit/shoes into equippedByTheme.default
  let equippedByTheme: Record<string, Record<string, string>> = {}
  if (data.equippedByTheme && typeof data.equippedByTheme === 'object') {
    equippedByTheme = data.equippedByTheme as any
  }
  if (!equippedByTheme.default) {
    equippedByTheme.default = {
      outfit: outfits.find((item) => item.id === data.outfit && xp >= item.xp)?.id ?? 'orange',
      shoes: shoes.find((item) => item.id === data.shoes && xp >= item.xp)?.id ?? 'orange',
    }
  }

  return {
    history,
    favorites: Array.isArray(data.favorites) ? validIds.filter((id) => data.favorites!.includes(id)) : [],
    plan: isPlan(plan) && plan.selectedIds.every((id) => validIds.includes(id)) ? plan : defaultPlan,
    goal: typeof goal === 'number' && Number.isInteger(goal) && goal >= 1 && goal <= 7 ? goal : 3,
    outfit: equippedByTheme.default.outfit,
    shoes: equippedByTheme.default.shoes,
    sound: typeof data.sound === 'boolean' ? data.sound : true,
    equippedByTheme,
  }
}

/** Returning false lets the UI keep the workout running and warn about unsaved progress. */
export function save(settings: Settings): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    return true
  } catch {
    return false
  }
}
