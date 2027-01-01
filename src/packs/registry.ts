import { exercises } from '../exercises'

export const defaultPack = {
  themeId: 'default',
  name: 'Default',
  version: 1,
  personaId: 'default',
  personaVersion: 1,
  model: '/instructor.glb',
  posters: Object.fromEntries(exercises.map(({ id }) => [id, '/moves/' + id + '.webp'])),
  videos: {} as Record<string, string>,
  studio: '/studio.webp',
  tokens: {
    accent: '#ff712e',
    ink: '#f8f8f9',
    gray: '#a4a5ad',
    line: '#303035',
    panel: '#1b1b1e',
    light: '#28282c',
    easing: 'ease',
  },
  sound: { tickHz: 520, goHz: 880 },
}

export type Pack = typeof defaultPack

// One persona can be shared by multiple themes. Overrides are relative to
// /packs/<owner>/v<version>/ so a changed asset always gets a new URL.
export interface Persona {
  personaId: string
  version: number
  model?: string
  posters?: Record<string, string>
  videos?: Record<string, string>
}

export interface Theme {
  themeId: string
  name: string
  version: number
  persona?: Persona
  studio?: string
  tokens?: Partial<Pack['tokens']>
  sound?: Partial<Pack['sound']>
}

function directory(id: string, version: number) {
  if (id === 'default' || !/^[a-z0-9-]+$/.test(id) || !Number.isSafeInteger(version) || version < 1)
    throw Error('Invalid pack ID or version')
  return '/packs/' + id + '/v' + version + '/'
}

function asset(directory: string, path: string | undefined, fallback: string) {
  if (!path) return fallback
  if (!path.split('/').every((part) => /^[\w-][\w.-]*$/.test(part))) throw Error('Invalid pack path')
  return directory + path
}

export function definePack(theme: Theme): Pack {
  const { themeId, name, version, persona } = theme
  const root = directory(themeId, version)
  const avatar = persona ? directory(persona.personaId, persona.version) : ''
  return {
    themeId,
    name,
    version,
    personaId: persona?.personaId ?? defaultPack.personaId,
    personaVersion: persona?.version ?? defaultPack.personaVersion,
    studio: asset(root, theme.studio, defaultPack.studio),
    model: asset(avatar, persona?.model, defaultPack.model),
    posters: Object.fromEntries(
      Object.entries(defaultPack.posters).map(([id, url]) => [
        id,
        asset(avatar, persona?.posters?.[id], url),
      ]),
    ),
    videos: Object.fromEntries(
      Object.keys(defaultPack.posters).map((id) => [
        id,
        persona?.videos?.[id] ? asset(avatar, persona.videos[id], '') : '',
      ]),
    ),
    tokens: { ...defaultPack.tokens, ...theme.tokens },
    sound: { ...defaultPack.sound, ...theme.sound },
  }
}

const privatePersona: Persona = {
  personaId: 'private-instructor',
  version: 1,
  // Inherit default model; posters are custom spicy stills
  posters: Object.fromEntries(exercises.map(({ id }) => [id, 'moves/' + id + '.webp'])),
  videos: {
    squat: 'moves/squat.mp4',
    'reverse-lunge': 'moves/reverse-lunge.mp4',
    plank: 'moves/plank.mp4',
    'glute-bridge': 'moves/glute-bridge.mp4',
    'push-up': 'moves/push-up.mp4',
    'jumping-jack': 'moves/jumping-jack.mp4',
    'bird-dog': 'moves/bird-dog.mp4',
  },
}

const privatePack = definePack({
  themeId: 'private-afterhours',
  name: 'Coach Laura',
  version: 1,
  persona: privatePersona,
  studio: 'room.webp',
  tokens: {
    accent: '#ff4d6d',
    panel: '#1a0a12',
    light: '#2a1218',
    ink: '#fce4ec',
    easing: 'ease-out',
  },
  sound: { tickHz: 420, goHz: 720 },
})

// The built-in files keep their original URLs for installed PWAs. The service
// worker versions the whole base snapshot by content hash.

export const packs: readonly Pack[] = [defaultPack, privatePack]

export function resolvePack(themeId: string, registry = packs): Pack {
  return registry.find((pack) => pack.themeId === themeId) ?? defaultPack
}

export function optionalAssets(pack: Pack) {
  const urls = [pack.model, pack.studio, ...Object.values(pack.posters)]
  return [...new Set(urls.filter((url) => url.startsWith('/packs/')))]
}
