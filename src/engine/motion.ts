import { AnimationMixer, type AnimationAction, type AnimationClip, type Object3D } from 'three/webgpu'
import { createRig, poses, type Rig } from './poses'

// Use clips named after exercise IDs when available. The shipping asset is
// entirely procedural, so it needs neither an AnimationMixer nor a second rig.
export function createMotion(model: Object3D, clips: AnimationClip[]) {
  const named = new Map<string, AnimationClip>()
  for (const clip of clips) {
    if (!Object.hasOwn(poses, clip.name)) continue
    if (named.has(clip.name) || !clip.validate() || !(clip.duration > 0)) {
      throw new Error('Invalid or duplicate instructor clip: ' + clip.name)
    }
    named.set(clip.name, clip)
  }
  let rig: Rig | undefined
  let mixer: AnimationMixer | undefined
  let action: AnimationAction | undefined
  let current = ''
  // A partial clip may omit channels that never move. Restore the rest pose
  // before blending systems so it cannot inherit a previous exercise's pose.
  const restore: (() => void)[] = []
  if (named.size) {
    model.traverse((node) => {
      if (node.type !== 'Bone') return
      const position = node.position.clone()
      const rotation = node.quaternion.clone()
      restore.push(() => {
        node.position.copy(position)
        node.quaternion.copy(rotation)
      })
    })
  }
  return (id: string, phase: number, dt = 0) => {
    if (current !== id) {
      action?.stop()
      action = undefined
      const clip = named.get(id)
      if (clip) {
        for (const reset of restore) reset()
        mixer ??= new AnimationMixer(model)
        action = mixer.clipAction(clip).play()
      } else {
        rig ??= createRig(model)
      }
      current = id
    }
    if (action) {
      // The app controls phase for scrubbing, thumbnails, pause and slow motion.
      action.time = phase * action.getClip().duration
      mixer!.update(0)
    } else {
      poses[id](rig!, phase, dt)
    }
  }
}
