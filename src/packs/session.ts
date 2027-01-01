import { defaultPack, packs, resolvePack, type Pack } from './registry'
import { preparePack, type PreparedPack } from './assets'

interface Snapshot {
  pack: Pack
  pending?: string
  failed?: boolean
}

export function createPackSession(registry = packs, prepare = preparePack) {
  const base: PreparedPack = { pack: defaultPack, dispose() {} }
  let active = base
  let snapshot: Snapshot = { pack: defaultPack }
  let pending: AbortController | undefined
  const listeners = new Set<() => void>()

  function publish(state: Snapshot) {
    snapshot = state
    for (const notify of listeners) notify()
  }
  function commit(next: PreparedPack, failed = false) {
    const old = active
    if (next.instructor) next.instructor.activate()
    else old.instructor?.restore()
    active = next
    pending = undefined
    publish({ pack: next.pack, failed })
    if (old !== next) old.dispose()
  }
  function reset() {
    pending?.abort()
    if (active !== base || pending || snapshot.failed) commit(base)
  }
  async function select(themeId: string) {
    const pack = resolvePack(themeId, registry)
    if (pack === defaultPack || document.hidden) return reset()
    pending?.abort()
    if (active.pack.themeId === pack.themeId) {
      pending = undefined
      publish({ pack: active.pack })
      return
    }
    const request = new AbortController()
    pending = request
    publish({ pack: active.pack, pending: pack.themeId })
    let next: PreparedPack | undefined
    try {
      next = await prepare(pack, request.signal)
      if (request.signal.aborted) return next.dispose()
      if (document.hidden) {
        next.dispose()
        return reset()
      }
      commit(next)
    } catch {
      next?.dispose()
      if (!request.signal.aborted) commit(base, true)
    }
  }
  return {
    select,
    reset,
    read: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

// A temporary selection belongs only to a single foreground visit. Neither
// localStorage nor sessionStorage can reselect a pack on restart or restore.
export function watchForeground(reset: () => void) {
  const restored = (event: PageTransitionEvent) => {
    if (event.persisted) reset()
  }
  document.addEventListener('visibilitychange', reset)
  window.addEventListener('pagehide', reset)
  window.addEventListener('pageshow', restored)
  return () => {
    document.removeEventListener('visibilitychange', reset)
    window.removeEventListener('pagehide', reset)
    window.removeEventListener('pageshow', restored)
  }
}
