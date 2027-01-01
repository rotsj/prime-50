import { beforeAll, expect, it } from 'vitest'
import { SkinnedMesh, Vector3 } from 'three/webgpu'
import { testInstructor } from './testInstructor'

const { model, sample, position } = await testInstructor()
const meshes: SkinnedMesh[] = []

beforeAll(() => {
  model.traverse((node) => {
    if (node instanceof SkinnedMesh) meshes.push(node)
  })
})

// Check the actual support surface. A shoe or hand touching the floor can
// otherwise mask a hovering knee or pelvis in whole-mesh bounds tests.
function clearance(joint: string) {
  const anchor = position(joint)
  const point = new Vector3()
  let lowest = Infinity
  for (const mesh of meshes) {
    const positions = mesh.geometry.attributes.position
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i)
      mesh.applyBoneTransform(i, point).applyMatrix4(mesh.matrixWorld)
      if ((point.x - anchor.x) ** 2 + (point.z - anchor.z) ** 2 < 0.1 ** 2) {
        lowest = Math.min(lowest, point.y)
      }
    }
  }
  return lowest
}

function slope(from: Vector3, to: Vector3) {
  return Math.atan2(to.y - from.y, to.z - from.z)
}

it.each(['push-up', 'knee-push-up'])('%s pivots as a unit and lowers the elbows back', (id) => {
  const kneeling = id === 'knee-push-up'
  sample(id, 0)
  const support = kneeling ? 'LeftLowerLeg' : 'LeftToes'
  const anchor = position(support)
  const top = position('LeftUpperArm')
  expect(clearance(support)).toBeLessThan(0.007)
  for (const phase of [0.25, 0.5, 0.75, 1]) {
    sample(id, phase)
    expect(position(support).distanceTo(anchor)).toBeLessThan(0.001)
    const pivot = position(kneeling ? 'LeftLowerLeg' : 'LeftFoot')
    const hip = position('Hips')
    const shoulder = position('LeftUpperArm')
    expect(slope(pivot, hip)).toBeCloseTo(slope(hip, shoulder), 3)
    if (phase === 0.5) {
      const elbow = position('LeftLowerArm')
      expect(top.y - shoulder.y).toBeGreaterThan(0.25)
      expect(shoulder.z - elbow.z).toBeGreaterThan(0.2)
      expect(Math.abs(elbow.z - position('LeftHand').z)).toBeLessThan(0.08)
      expect(clearance(support)).toBeLessThan(0.007)
    }
  }
})

it('bridges from a grounded pelvis to a straight shoulder–hip–knee line', () => {
  sample('glute-bridge', 0)
  const start = position('Hips')
  expect(clearance('Hips')).toBeLessThan(0.006)
  sample('glute-bridge', 0.5)
  const hip = position('Hips')
  const knee = position('LeftLowerLeg')
  expect(hip.y - start.y).toBeGreaterThan(0.13)
  expect(slope(position('LeftUpperArm'), hip)).toBeCloseTo(slope(hip, knee), 2)
  expect(Math.abs(knee.z - position('LeftFoot').z)).toBeLessThan(0.01)
})

it.each([
  [0.25, 'Left', 'Right'],
  [0.75, 'Right', 'Left'],
] as const)('alternates opposite limbs at phase %s in dead bug and bird dog', (phase, arm, leg) => {
  sample('dead-bug', phase)
  expect(clearance('Hips')).toBeLessThan(0.006)
  expect(position(arm + 'Hand').z).toBeLessThan(-0.75)
  expect(position(leg + 'Foot').z).toBeGreaterThan(0.9)
  expect(position(leg + 'Hand').y).toBeGreaterThan(0.6)
  expect(position(arm + 'LowerLeg').z).toBeCloseTo(position('Hips').z, 3)
  expect(position(arm + 'Foot').y).toBeCloseTo(position(arm + 'LowerLeg').y, 3)

  sample('bird-dog', phase)
  expect(clearance(arm + 'LowerLeg')).toBeLessThan(0.006)
  expect(position(leg + 'Hand').y).toBeCloseTo(0.022, 3)
  expect(position(arm + 'Hand').z).toBeGreaterThan(0.75)
  expect(position(leg + 'Foot').z).toBeLessThan(-0.95)
  expect(Math.abs(position(arm + 'Hand').y - position(arm + 'UpperArm').y)).toBeLessThan(0.03)
  expect(Math.abs(position(leg + 'Foot').y - position('Hips').y)).toBeLessThan(0.03)
})
