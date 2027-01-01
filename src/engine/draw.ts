import type { Studio } from './studio'
import type { Exercise, CameraPreset } from '../exercises'
import { createRig, poses } from './poses'

const angles = { side: -1.46, front: 0, threeQuarter: -0.8 }
const rigs = new WeakMap<Studio, ReturnType<typeof createRig>>()
export function draw(
  studio: Studio,
  move: Exercise,
  phase: number,
  camera: CameraPreset,
  width: number,
  height: number,
  thumb = false,
  refit = true,
  dt = 0,
) {
  if (!rigs.has(studio)) rigs.set(studio, createRig(studio.model))
  poses[move.id](rigs.get(studio)!, phase, dt)
  if (refit) {
    const floor = move.frameHeight < 1.3
    const tilt = floor ? 0.23 : thumb ? 0.14 : 0.108
    const h = thumb && move.id === 'reverse-lunge' ? 1.5 : move.frameHeight
    const side = camera === 'side'
    const size = Math.max(
      h * (thumb ? 1.12 : 1.27) + (side ? 0.04 : 0.23),
      ((camera === 'front' && !floor ? 2.32 : thumb ? 2.7 : 2.8) * height) / width,
    )
    // Keep floor contact clear of the controls even in portrait orientation.
    const center = thumb
      ? h * 0.49 - (side ? 0 : 0.06)
      : Math.min(size * 0.32, Math.max(h * 0.4, size * 0.285)) - (side ? 0 : 0.085)
    studio.frame(width, height, size, center, angles[camera], tilt)
  }
  studio.render()
}
