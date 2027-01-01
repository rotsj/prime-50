import { createHash } from 'node:crypto'

type Asset = { path: string; size: number; read: () => Buffer }

export function offlineSnapshot(template: string, assets: Asset[]) {
  // All deployed files count toward Pages limits, including optional packs.
  // Reserve one slot for the generated worker, replacing any previous build.
  const files = assets.filter(({ path }) => path !== '/sw.js')
  if (files.length + 1 > 20_000) throw Error('Cloudflare Pages file count exceeds 20,000')
  const core: string[] = []
  const hash = createHash('sha256').update(template)
  let bytes = 0
  for (const file of files.sort((a, b) => a.path.localeCompare(b.path, 'en'))) {
    if (file.size > 25 * 1024 ** 2) throw Error(file.path + ' exceeds Cloudflare Pages file limit')
    // Changing a downloadable pack must not invalidate an installed app.
    if (file.path === '/_headers' || file.path.startsWith('/packs/')) continue
    bytes += file.size
    core.push(file.path)
    hash.update(file.path).update(file.read())
  }
  const worker = template
    .replace('__VERSION__', hash.digest('hex').slice(0, 16))
    .replace('__FILES__', () => JSON.stringify(core))
  if (bytes + Buffer.byteLength(worker) > 6 * 1024 ** 2) throw Error('Initial payload exceeds 6 MiB')
  return worker
}
