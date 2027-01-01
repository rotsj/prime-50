import { Vector3 } from 'three/webgpu'

/**
 * Two rigid segments reaching from root to target. The pole is a direction
 * in model space towards the knee or elbow. Reuse the solver for each limb
 * sequentially, consuming joint and end before the next solve.
 */
export class TwoBoneIK {
  readonly joint = new Vector3()
  readonly end = new Vector3()
  private readonly axis = new Vector3()
  private readonly bend = new Vector3()

  solve(root: Vector3, target: Vector3, pole: Vector3, upper: number, lower: number) {
    const { axis, bend, joint, end } = this
    const distance = axis.subVectors(target, root).length()
    if (distance > 1e-8) axis.divideScalar(distance)
    else axis.set(0, -1, 0)
    // Project the hint onto the plane perpendicular to the reach.
    bend.copy(pole).addScaledVector(axis, -pole.dot(axis))
    if (bend.lengthSq() < 1e-12) {
      if (Math.abs(axis.x) < 0.9) bend.set(1, 0, 0)
      else bend.set(0, 1, 0)
      bend.addScaledVector(axis, -bend.dot(axis))
    }
    bend.normalize()
    const reach = Math.min(upper + lower, Math.max(Math.abs(upper - lower), distance, 1e-8))
    const along = (upper * upper - lower * lower + reach * reach) / (2 * reach)
    const offset = Math.sqrt(Math.max(0, upper * upper - along * along))
    joint.copy(root).addScaledVector(axis, along).addScaledVector(bend, offset)
    end.copy(root).addScaledVector(axis, reach)
  }
}
