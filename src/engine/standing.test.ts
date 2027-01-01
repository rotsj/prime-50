import { beforeAll, expect, it } from 'vitest'
import { SkinnedMesh, Vector3 } from 'three/webgpu'
import { testInstructor } from './testInstructor'
import { exercises } from '../exercises'

const { model, sample, position, baked } = await testInstructor()
const soles: { mesh: SkinnedMesh; index: number; point: Vector3 }[] = []

beforeAll(() => {
  model.traverse((mesh) => {
    if (!(mesh instanceof SkinnedMesh)) return
    const positions = mesh.geometry.attributes.position
    for (let index = 0; index < positions.count; index++) {
      const point = new Vector3().fromBufferAttribute(positions, index)
      if (point.y < 0.015) soles.push({ mesh, index, point })
    }
  })
})

function kneeAngle(side: string) {
  const knee = position(side + 'LowerLeg')
  const thigh = position(side + 'UpperLeg').sub(knee)
  const shin = position(side + 'Foot').sub(knee)
  return (thigh.angleTo(shin) * 180) / Math.PI
}

it('plants both feet before the deepest part of each lunge, bending both knees', () => {
  for (const [phase, front, rear] of [
    [0.25, 'Left', 'Right'],
    [0.75, 'Right', 'Left'],
  ] as const) {
    sample('reverse-lunge', phase)
    const knee = position(front + 'LowerLeg')
    const ankle = position(front + 'Foot')
    expect(Math.hypot(knee.x - ankle.x, knee.z - ankle.z)).toBeLessThan(0.055)
    expect(position(rear + 'LowerLeg').y).toBeLessThan(0.19)
    for (const side of [front, rear]) expect(Math.abs(kneeAngle(side) - 90)).toBeLessThan(16)
    const toes = position(rear + 'Toes')
    for (const delta of [-0.06, 0.06]) {
      sample('reverse-lunge', phase + delta)
      expect(position(rear + 'Toes').distanceTo(toes)).toBeLessThan(0.001)
      expect(position(front + 'Foot').distanceTo(ankle)).toBeLessThan(0.001)
    }
  }
})

it('tracks both knees over the feet as the squat descends to near parallel', () => {
  for (const side of ['Left', 'Right']) {
    let last = 0
    for (let frame = 0; frame <= 32; frame++) {
      sample('squat', frame / 64)
      const knee = position(side + 'LowerLeg')
      expect(knee.z).toBeGreaterThanOrEqual(last - 0.001)
      expect(Math.abs(knee.x - position(side + 'Foot').x)).toBeLessThan(0.04)
      last = knee.z
    }
    expect(position('Hips').y - position(side + 'LowerLeg').y).toBeLessThan(0.075)
    expect(position(side + 'Hand').z - position(side + 'UpperArm').z).toBeGreaterThan(0.5)
  }
})

it('jumps twice per jack, spreading and closing the feet only during flight', () => {
  const world = new Vector3()
  let flights = 0
  let airborne = false
  let previousWidth = 0
  let widest = 0
  for (let frame = 0; frame <= 100; frame++) {
    sample('jumping-jack', frame / 100)
    let left = Infinity
    let right = Infinity
    for (const { mesh, index, point } of soles) {
      mesh.applyBoneTransform(index, world.copy(point)).applyMatrix4(mesh.matrixWorld)
      widest = Math.max(widest, Math.abs(world.x))
      if (point.x > 0) left = Math.min(left, world.y)
      else right = Math.min(right, world.y)
    }
    expect(Math.abs(left - right)).toBeLessThan(0.001)
    expect(Math.min(left, right)).toBeGreaterThan(-0.001)
    const width = position('LeftFoot').x - position('RightFoot').x
    const inFlight = left > 0.002
    if (inFlight && !airborne) flights++
    if (frame && !inFlight && !airborne)
      expect(width).toBeCloseTo(previousWidth, baked.has('jumping-jack') ? 4 : 5)
    if (frame === 25 || frame === 75) expect(left).toBeGreaterThan(0.05)
    if (frame === 50) expect(width).toBeGreaterThan(0.6)
    if (frame === 0 || frame === 100) expect(width).toBeLessThan(0.22)
    airborne = inFlight
    previousWidth = width
  }
  expect(flights).toBe(2)
  expect(widest).toBeLessThan(0.445)
  const interval = exercises.find((e) => e.id === 'jumping-jack')!.cycleSec * 0.05
  for (const middle of [0.25, 0.75]) {
    const [a, b, c] = [-0.05, 0, 0.05].map((delta) => {
      sample('jumping-jack', middle + delta)
      return position('Hips').y
    })
    expect((2 * b - a - c) / interval ** 2).toBeCloseTo(9.8, 0)
  }
})

it('raises the heels without changing knee flexion', () => {
  sample('calf-raise', 0)
  const angle = kneeAngle('Left')
  const heel = position('LeftFoot').y
  for (let frame = 0; frame <= 16; frame++) {
    sample('calf-raise', frame / 32)
    expect(Math.abs(kneeAngle('Left') - angle)).toBeLessThan(1)
  }
  expect(position('LeftFoot').y - heel).toBeGreaterThan(0.05)
})

it('keeps the shins near vertical as the hips move back in a hinge', () => {
  sample('hip-hinge', 0.5)
  expect(position('Hips').z).toBeLessThan(-0.2)
  expect(Math.abs(position('LeftLowerLeg').z - position('LeftFoot').z)).toBeLessThan(0.025)
  expect(kneeAngle('Left')).toBeGreaterThan(135)
  expect(position('LeftUpperArm').z - position('Hips').z).toBeGreaterThan(0.3)
})

it('sweeps both hands around shoulder height with extended arms', () => {
  for (const side of ['Left', 'Right']) {
    for (let frame = 0; frame < 16; frame++) {
      sample('arm-circle', frame / 16)
      const offset = position(side + 'Hand').sub(position(side + 'UpperArm'))
      expect(Math.abs(offset.x)).toBeGreaterThan(0.49)
      expect(Math.hypot(offset.y, offset.z)).toBeCloseTo(0.17, 1)
    }
  }
})
