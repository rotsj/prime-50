import { expect, it } from 'vitest'
import { AnimationClip, Bone, VectorKeyframeTrack } from 'three/webgpu'
import { createMotion, validateMotion } from './motion'
import { testInstructor } from './testInstructor'

function clip(id: string, bone = 'Hips') {
  return new AnimationClip(id, 2, [
    new VectorKeyframeTrack(bone + '.position', [0, 1, 2], [0, 1, 0, 0, 0.5, 0, 0, 1, 0]),
  ])
}

it('plays an imported action at normalized time, including pause and reverse seeks', () => {
  const root = new Bone()
  root.name = 'NewRig'
  const pose = createMotion(root, [clip('squat', root.name)])
  for (const [phase, y] of [
    [0, 1],
    [0.5, 0.5],
    [0.5, 0.5],
    [0.25, 0.75],
    [1, 1],
  ]) {
    pose('squat', phase, 0.2)
    expect(root.position.y).toBeCloseTo(y)
  }
})

it('switches between a partial clip and procedural moves without leaking bone transforms', async () => {
  const { model } = await testInstructor()
  const hips = model.getObjectByName('Hips')!
  const arm = model.getObjectByName('LeftUpperArm')!
  const rest = arm.quaternion.clone()
  const pose = createMotion(model, [clip('squat'), clip('unrelated')])
  for (let i = 0; i < 2; i++) {
    pose('push-up', 0.5)
    expect(arm.quaternion.angleTo(rest)).toBeGreaterThan(0.5)
    pose('squat', 0.5)
    expect(arm.quaternion.angleTo(rest)).toBeLessThan(0.001)
    expect(hips.position.y).toBeCloseTo(0.5)
  }
})

it('rejects duplicate or zero-length exercise clips', () => {
  expect(() => createMotion(new Bone(), [clip('squat'), clip('squat')])).toThrow('squat')
  expect(() => createMotion(new Bone(), [new AnimationClip('squat', 0, [])])).toThrow('squat')
})

it('checks every staged exercise against a moving, visible skeleton', async () => {
  const { model, sample } = await testInstructor()
  expect(() => validateMotion(model, sample)).not.toThrow()
  expect(() => validateMotion(model, () => {})).toThrow('No instructor movement')
  model.visible = false
  expect(() => validateMotion(model, sample)).toThrow('rigged instructor')
})
