import { defaultPack, optionalAssets, type Pack } from './registry'

const prefix = 'prime50-pack-'

export interface PreparedPack {
  pack: Pack
  instructor?: { activate(): void; restore(): void }
  dispose(): void
}

// Cache names are unique per attempt. A cancelled download can never delete
// a more recent selection of the same version. A lock protects other tabs.
export async function prunePacks() {
  try {
    const names = (await caches.keys()).filter((name) => name.startsWith(prefix))
    await Promise.all(
      names.map((name) => {
        if (!navigator.locks) return caches.delete(name)
        return navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
          if (lock) await caches.delete(name)
        })
      }),
    )
  } catch {
    // Default playback doesn't depend on access to optional storage.
  }
}

async function openBucket(name: string) {
  if (!navigator.locks) return { cache: await caches.open(name), release() {} }
  let release!: () => void
  const lifetime = new Promise<void>((resolve) => {
    release = resolve
  })
  const cache = await new Promise<Cache>((resolve, reject) => {
    navigator.locks
      .request(name, async () => {
        resolve(await caches.open(name))
        await lifetime
      })
      .catch(reject)
  })
  return { cache, release }
}

export async function preparePack(pack: Pack, signal: AbortSignal): Promise<PreparedPack> {
  const paths = optionalAssets(pack)
  if (!paths.length) return { pack, dispose() {} }
  const version = `${pack.themeId}-v${pack.version}-${pack.personaId}-v${pack.personaVersion}`
  const bucketName = prefix + version + '-' + crypto.randomUUID()
  const bucket = await openBucket(bucketName)
  const urls = new Map<string, string>()
  let instructor: Awaited<ReturnType<typeof import('../engine/live').prepareInstructor>> | undefined
  // Remove a pending cache immediately on pagehide, even if the decoder
  // is suspended before it can settle. A new boot also collects orphaned caches.
  let dropped = false
  function dropBucket() {
    if (dropped) return
    dropped = true
    signal.removeEventListener('abort', dropBucket)
    bucket.release()
    void caches.delete(bucketName).catch(() => {})
  }
  signal.addEventListener('abort', dropBucket, { once: true })
  function dispose() {
    instructor?.dispose()
    for (const url of urls.values()) URL.revokeObjectURL(url)
    dropBucket()
  }
  try {
    signal.throwIfAborted()
    await bucket.cache.addAll(
      paths.map(
        (path) => new Request(path, { signal, mode: 'same-origin', redirect: 'error', cache: 'no-store' }),
      ),
    )
    // Blob URLs pin exactly the bytes we validated, even on a first visit
    // without a controlling service worker or after a network interruption.
    for (const path of paths) {
      signal.throwIfAborted()
      const response = await bucket.cache.match(path)
      if (!response?.ok) throw Error('Missing pack asset ' + path)
      urls.set(path, URL.createObjectURL(await response.blob()))
    }
    const local = (path: string) => urls.get(path) ?? path
    await Promise.all(
      paths
        .filter((path) => path !== pack.model)
        .map(async (path) => {
          const image = new Image()
          image.src = local(path)
          await image.decode()
        }),
    )
    signal.throwIfAborted()
    const ready = {
      ...pack,
      studio: local(pack.studio),
      model: local(pack.model),
      posters: Object.fromEntries(Object.entries(pack.posters).map(([id, path]) => [id, local(path)])),
    }
    if (pack.model === defaultPack.model) return { pack: ready, dispose }
    const { prepareInstructor, restoreInstructor } = await import('../engine/live')
    signal.throwIfAborted()
    instructor = await prepareInstructor(ready.model)
    signal.throwIfAborted()
    return { pack: ready, instructor: { activate: instructor.activate, restore: restoreInstructor }, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
