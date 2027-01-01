import { useSyncExternalStore } from 'react'
import { prunePacks } from './assets'
import { createPackSession, watchForeground } from './session'

export const packSession = createPackSession()

export function usePack() {
  return useSyncExternalStore(packSession.subscribe, packSession.read)
}

export function startPacks() {
  const root = document.documentElement
  function apply() {
    const { pack } = packSession.read()
    root.dataset.theme = pack.themeId
    root.dataset.persona = pack.personaId
    root.style.setProperty('--studio-background', 'url("' + pack.studio + '")')
    for (const [key, value] of Object.entries(pack.tokens)) root.style.setProperty('--' + key, value)
  }
  apply()
  const unsubscribe = packSession.subscribe(apply)
  const stop = watchForeground(packSession.reset)
  void prunePacks()
  return () => {
    stop()
    packSession.reset()
    unsubscribe()
  }
}
