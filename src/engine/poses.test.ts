import { beforeAll, describe, expect, it } from 'vitest'
import { Mesh, Object3D, SkinnedMesh, Vector3 } from 'three/webgpu'
import { testInstructor } from './testInstructor'
import { exercises } from '../exercises'
import { defaultPack, packs } from '../packs/registry'
import { createRig, poses } from './poses'

const { model, sample, position, baked } = await testInstructor()
const bones: Object3D[] = []

beforeAll(() => {
  model.traverse((node) => {
    if (node.type === 'Bone') bones.push(node)
  })
  expect(bones.length).toBeGreaterThan(0)
})

it('maps each stable ID to one animation and supplies coaching and timing', () => {
  expect(exercises.map((move) => move.id).sort()).toEqual(Object.keys(poses).sort())
  for (const name of baked) expect(Object.hasOwn(poses, name), 'Unknown exercise clip ' + name).toBe(true)
  for (const move of exercises) {
    expect(move.cues).toHaveLength(3)
    expect([...move.cues, move.easier].every((text) => text.trim())).toBe(true)
    expect(move.defaultRestSec).toBeGreaterThanOrEqual(15)
    expect(move.defaultRestSec).toBeLessThanOrEqual(20)
    expect(move.defaultWorkSec).toBeGreaterThanOrEqual(30)
    expect(move.defaultWorkSec).toBeLessThanOrEqual(45)
    expect(move.cycleSec).toBeGreaterThan(0)
    expect(move.previewPhase).toBeGreaterThanOrEqual(0)
    expect(move.previewPhase).toBeLessThan(1)
  }
})

it('rejects a model with a missing skeleton', () => {
  expect(() => createRig(new Object3D())).toThrow('Missing instructor bone Hips')
})

describe.each(exercises)('$name', (move) => {
  it('loops smoothly with visible motion and a repeatable pose after switching exercises', () => {
    sample(move.id, 0)
    const start = bones.map((bone) => bone.matrixWorld.clone())
    const previous = bones.map((bone) => bone.quaternion.clone())
    let maxStep = 0
    for (let i = 1; i <= 96; i++) {
      sample(move.id, i / 96)
      bones.forEach((bone, j) => {
        maxStep = Math.max(maxStep, previous[j].angleTo(bone.quaternion))
        previous[j].copy(bone.quaternion)
      })
    }
    expect(maxStep).toBeGreaterThan(0.0001)
    expect(maxStep).toBeLessThan(0.25)
    for (const phase of [1, 0]) {
      sample(move.id, phase)
      bones.forEach((bone, j) => {
        const error = bone.matrixWorld.elements.map((n, k) => Math.abs(n - start[j].elements[k]))
        expect(Math.max(...error)).toBeLessThan(1e-6)
      })
      // Leave the rig in another exercise before recalling the starting pose.
      sample(move.id === 'dead-bug' ? 'squat' : 'dead-bug', 0.25)
    }
  })
})

// Check each distinct rig once even when several themes share a character.
for (const path of new Set(packs.map((pack) => pack.model))) {
  const rig = path === defaultPack.model ? { model, sample } : await testInstructor('public' + path)
  const meshes: SkinnedMesh[] = []
  let draws = 2 // mat and floor shadow
  rig.model.traverseVisible((node) => {
    if (node instanceof SkinnedMesh) meshes.push(node)
    if (node instanceof Mesh) {
      // The key light also draws each shadow caster. Budget for an equipped tank.
      for (const material of [node.material].flat()) draws += material.name === 'Tank' ? 1 : 2
    }
  })
  it(path + ' fits the mobile draw call budget', () => {
    expect(meshes.length).toBeGreaterThan(0)
    expect(draws).toBeLessThanOrEqual(15)
  })
  it.each(exercises)(path + ' keeps $name on the mat and inside the camera frame', (move) => {
    const point = new Vector3()
    let lowest = Infinity
    let highest = -Infinity
    let radiusSquared = 0
    for (let frame = 0; frame < 8; frame++) {
      rig.sample(move.id, frame / 8)
      for (const mesh of meshes) {
        const positions = mesh.geometry.attributes.position
        for (let i = 0; i < positions.count; i++) {
          point.fromBufferAttribute(positions, i)
          mesh.applyBoneTransform(i, point).applyMatrix4(mesh.matrixWorld)
          lowest = Math.min(lowest, point.y)
          highest = Math.max(highest, point.y)
          radiusSquared = Math.max(radiusSquared, point.x ** 2 + point.z ** 2)
        }
      }
    }
    // Sub-millimetre tolerance for compressed vertex attributes.
    expect(lowest).toBeGreaterThan(-0.001)
    expect(lowest).toBeLessThan(0.006)
    expect(highest).toBeLessThan(move.frameHeight + 0.02)
    // Minimum orthographic width from draw.ts, including all orbit angles.
    expect(radiusSquared).toBeLessThan((move.frameHeight < 1.3 ? 1.4 : 1.16) ** 2)
  })
}

it.each([
  ['push-up', 'Hand', 0.022],
  ['knee-push-up', 'Hand', 0.022],
  ['glute-bridge', 'Foot', 0.0852],
  ['squat', 'Foot', 0.0855],
  ['calf-raise', 'Toes', 0.0425],
] as const)('fixes %s contact points throughout the cycle', (id, joint, height) => {
  for (const side of ['Left', 'Right']) {
    sample(id, 0)
    const anchor = position(side + joint)
    expect(anchor.y).toBeCloseTo(height, 4)
    for (let frame = 1; frame <= 32; frame++) {
      sample(id, frame / 32)
      expect(position(side + joint).distanceTo(anchor)).toBeLessThan(baked.has(id) ? 5e-5 : 1e-5)
    }
  }
})

it('holds a forearm plank with elbows beneath shoulders and toes on the mat', () => {
  for (const side of ['Left', 'Right']) {
    sample('plank', 0)
    const anchor = position(side + 'LowerArm')
    for (let frame = 0; frame <= 32; frame++) {
      sample('plank', frame / 32)
      const shoulder = position(side + 'UpperArm')
      const elbow = position(side + 'LowerArm')
      const wrist = position(side + 'Hand')
      expect(elbow.distanceTo(anchor)).toBeLessThan(0.005)
      expect(Math.abs(elbow.y - 0.045)).toBeLessThan(0.01)
      expect(Math.hypot(shoulder.x - elbow.x, shoulder.z - elbow.z)).toBeLessThan(0.04)
      expect(wrist.z - elbow.z).toBeGreaterThan(0.21)
      expect(Math.abs(wrist.y - elbow.y)).toBeLessThan(0.035)
      expect(Math.abs(position(side + 'Toes').y - 0.0425)).toBeLessThan(0.005)
    }
  }
})

it('alternates the lunging leg while keeping the other foot down', () => {
  sample('reverse-lunge', 0)
  const standing = position('Hips')
  for (const [phase, back, front] of [
    [0.25, 'Right', 'Left'],
    [0.75, 'Left', 'Right'],
  ] as const) {
    sample('reverse-lunge', phase)
    expect(position(back + 'Toes').z).toBeLessThan(-0.6)
    expect(position(back + 'Toes').y).toBeCloseTo(0.0425, 4)
    expect(position(front + 'Foot').y).toBeCloseTo(0.0855, 4)
    expect(position('Hips').y).toBeLessThan(standing.y - 0.25)
    expect(position('Hips').z).toBeLessThan(standing.z - 0.2)
  }
})
