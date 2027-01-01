import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three/webgpu'
import { TwoBoneIK } from './ik'

describe('two-bone reach', () => {
  const root = new Vector3(1, 2, 3)
  const target = new Vector3(1, 1, 3)
  const pole = new Vector3(0, 0, 1)

  it('uses the pole to pick between mirror solutions, with no change in segment lengths', () => {
    const chain = new TwoBoneIK()
    for (const sign of [-1, 1]) {
      chain.solve(root, target, pole.clone().multiplyScalar(sign), 0.9, 0.7)
      expect(chain.end.distanceTo(target)).toBeCloseTo(0)
      expect(chain.joint.distanceTo(root)).toBeCloseTo(0.9)
      expect(chain.joint.distanceTo(chain.end)).toBeCloseTo(0.7)
      expect(Math.sign(chain.joint.z - root.z)).toBe(sign)
    }
  })

  it('clamps both unreachable extremes, including a target coinciding with the root', () => {
    const chain = new TwoBoneIK()
    chain.solve(root, target, pole, 0.4, 0.3)
    expect(chain.end.distanceTo(root)).toBeCloseTo(0.7)
    chain.solve(root, root, pole, 0.4, 0.3)
    expect(chain.end.distanceTo(root)).toBeCloseTo(0.1)
    expect(chain.joint.distanceTo(root)).toBeCloseTo(0.4)
    expect(chain.joint.distanceTo(chain.end)).toBeCloseTo(0.3)
    chain.solve(root, root, pole, 0.4, 0.4)
    expect(chain.joint.distanceTo(root)).toBeCloseTo(0.4)
  })

  it('still flexes perpendicular to the reach if the pole is parallel to it', () => {
    const chain = new TwoBoneIK()
    chain.solve(root, target, new Vector3(0, 2, 0), 0.8, 0.8)
    expect(chain.joint.y).toBeCloseTo(1.5)
    expect(chain.joint.distanceTo(root)).toBeCloseTo(0.8)
    expect(chain.joint.distanceTo(target)).toBeCloseTo(0.8)
  })
})
