// import type { Pack } from './packs/registry'

export type RewardItem = {
  id: string
  name: string
  xp: number
  colors?: Record<string, string>
  showMaterials?: readonly string[]
  showNodes?: readonly string[]
  badge?: string
}

export type RewardSlot = {
  id: string
  label: string
  starterId: string
  items: readonly RewardItem[]
}

export type RewardCatalogs = Readonly<Record<string, readonly RewardSlot[]>>

const defaultOutfit: RewardSlot = {
  id: 'outfit',
  label: 'Training outfit',
  starterId: 'orange',
  items: [
    { id: 'orange', name: 'Citrus', xp: 0, colors: { Top: '#ff711c', Leggings: '#40404d' }, showMaterials: [] },
    { id: 'turquoise', name: 'Lagoon', xp: 50, colors: { Top: '#0ca89d', Leggings: '#193e47' }, showMaterials: ['Tank'] },
    { id: 'violet', name: 'Iris', xp: 150, colors: { Top: '#9759ef', Leggings: '#36204c' } },
    { id: 'blue', name: 'Cobalt', xp: 300, colors: { Top: '#2962ef', Leggings: '#202540' }, showMaterials: ['Tank'] },
  ],
}

const defaultShoes: RewardSlot = {
  id: 'shoes',
  label: 'Shoes',
  starterId: 'orange',
  items: [
    { id: 'orange', name: 'Citrus', xp: 0, colors: { Shoes: '#ff711c' } },
    { id: 'white', name: 'Cloud', xp: 20, colors: { Shoes: '#faf9f5' } },
    { id: 'slate', name: 'Slate', xp: 100, colors: { Shoes: '#40485a' } },
    { id: 'lime', name: 'Volt', xp: 200, colors: { Shoes: '#c4ed40' } },
  ],
}

const privateOutfit: RewardSlot = {
  id: 'outfit',
  label: 'Coach set',
  starterId: 'basic',
  items: [
    { id: 'basic', name: 'Sports bra', xp: 0, colors: { Top: '#ff4d6d', Leggings: '#2a0a12' } },
    { id: 'tease', name: 'Tease', xp: 30, colors: { Top: '#f5d0d5', Leggings: '#f0c0c8' } },
    { id: 'oil', name: 'Oiled', xp: 80, colors: { Top: '#e8c9a0', Leggings: '#d4b08c' } },
    { id: 'seduce', name: 'Seduce', xp: 150, colors: { Top: '#ffb3c1', Leggings: '#ffd6e0' } },
  ],
}

const privateAccent: RewardSlot = {
  id: 'accent',
  label: 'Intensity',
  starterId: 'none',
  items: [
    { id: 'none', name: 'None', xp: 0 },
    { id: 'bounce', name: 'Bounce', xp: 40, colors: { Top: '#ff9eb5' } },
    { id: 'climax', name: 'Climax', xp: 100, badge: 'private' },
  ],
}

export const rewardCatalogs: RewardCatalogs = {
  default: [defaultOutfit, defaultShoes],
  'private-afterhours': [privateOutfit, privateAccent],
}

export function getCatalog(themeId: string): readonly RewardSlot[] {
  return rewardCatalogs[themeId] ?? rewardCatalogs.default
}

export function resolveEquipped(
  themeId: string,
  equipped: Record<string, string> | undefined,
  xp: number,
): Record<string, RewardItem> {
  const catalog = getCatalog(themeId)
  const result: Record<string, RewardItem> = {}
  for (const slot of catalog) {
    const chosenId = equipped?.[slot.id] ?? slot.starterId
    const item = slot.items.find((i) => i.id === chosenId && xp >= i.xp) ?? slot.items.find((i) => i.id === slot.starterId)!
    result[slot.id] = item
  }
  return result
}
