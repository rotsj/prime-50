import { Object3D, Quaternion, Vector3 } from 'three/webgpu'
import { TwoBoneIK } from './ik'

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const { PI, sin, cos, atan2, hypot, max } = Math
const halfPi = PI / 2
const sides = [-1, 1] as const
type Side = (typeof sides)[number]

function limb(model: Object3D, side: Side) {
  const name = side > 0 ? 'Left' : 'Right'
  const upperArm = bone(model, name + 'UpperArm')
  const lowerArm = bone(model, name + 'LowerArm')
  const hand = bone(model, name + 'Hand')
  const upperLeg = bone(model, name + 'UpperLeg')
  const lowerLeg = bone(model, name + 'LowerLeg')
  const foot = bone(model, name + 'Foot')
  const toes = bone(model, name + 'Toes')
  return {
    upperArm,
    lowerArm,
    hand,
    upperLeg,
    lowerLeg,
    foot,
    toes,
    arm: lowerArm.position.length(),
    forearm: hand.position.length(),
    thigh: lowerLeg.position.length(),
    shin: foot.position.length(),
  }
}

function bone(model: Object3D, name: string) {
  const match = model.getObjectByName(name)
  if (!match) throw new Error('Missing instructor bone ' + name)
  return match
}

/**
 * The instructor uses a T bind pose with identity rotations. All targets are
 * model-local metres (+Y up, +Z forward). Solve every frame from the phase,
 * so a seek, pause or exercise change never depends on the preceding pose.
 */
export class Rig {
  private readonly hips: Object3D
  private readonly spine: Object3D
  private readonly chest: Object3D
  private readonly neck: Object3D
  private readonly head: Object3D
  private readonly ponytail: Object3D
  private readonly limbs: Record<Side, ReturnType<typeof limb>>
  readonly shoulder = new Vector3()

  // Scratch storage reused for all four chains.
  private readonly solver = new TwoBoneIK()
  private readonly root = new Vector3()
  private readonly target = new Vector3()
  private readonly pole = new Vector3()
  private readonly upper = new Quaternion()
  private readonly lower = new Quaternion()
  private readonly rotation = new Quaternion()
  private readonly chestRotation = new Quaternion()

  constructor(model: Object3D) {
    this.hips = bone(model, 'Hips')
    this.spine = bone(model, 'Spine')
    this.chest = bone(model, 'Chest')
    this.neck = bone(model, 'Neck')
    this.head = bone(model, 'Head')
    this.ponytail = bone(model, 'Ponytail')
    this.limbs = { [-1]: limb(model, -1), 1: limb(model, 1) }
  }

  body(
    height: number,
    z: number,
    pitch: number,
    gaze: number,
    sway: number,
    chestPitch = pitch,
    supine = false,
  ) {
    const { hips, spine, chest, neck, head, shoulder, ponytail } = this
    hips.position.set(0, height, z)
    hips.quaternion.setFromAxisAngle(X, pitch)
    const middle = (chestPitch + pitch) / 2
    spine.quaternion.setFromAxisAngle(X, middle - pitch)
    chest.quaternion.setFromAxisAngle(X, chestPitch - middle)
    this.chestRotation.setFromAxisAngle(X, chestPitch)
    const neckPitch = supine ? -halfPi + (gaze - chestPitch) * 0.7 : (chestPitch + gaze) / 2
    neck.quaternion.setFromAxisAngle(X, neckPitch - chestPitch)
    head.quaternion.setFromAxisAngle(X, gaze - neckPitch)
    // Keep the tail hanging under gravity, or fan it out onto the mat.
    if (supine) {
      ponytail.quaternion
        .setFromAxisAngle(X, -gaze)
        .multiply(this.rotation.setFromAxisAngle(Z, -halfPi))
        .multiply(this.rotation.setFromAxisAngle(X, 0.1))
    } else ponytail.quaternion.setFromAxisAngle(X, sway - 0.31 * gaze)
    const offset = this.limbs[1].upperArm.position.y
    shoulder.set(
      0,
      height + spine.position.y * cos(pitch) + chest.position.y * cos(middle) + offset * cos(chestPitch),
      z + spine.position.y * sin(pitch) + chest.position.y * sin(middle) + offset * sin(chestPitch),
    )
  }

  // Orient a segment without introducing twist across the elbow or knee.
  // The bind direction is down for legs and lateral for arms.
  private segment(out: Quaternion, from: Vector3, to: Vector3, arm: Side | 0) {
    const x = to.x - from.x,
      y = to.y - from.y,
      z = to.z - from.z
    const pitch = hypot(y, z) < 1e-8 ? 0 : atan2(-z, -y)
    out
      .setFromAxisAngle(X, pitch)
      .multiply(this.rotation.setFromAxisAngle(Z, atan2(x, hypot(y, z)) - arm * halfPi))
  }

  leg(
    side: Side,
    x: number,
    y: number,
    z: number,
    footPitch: number,
    bendZ = 1,
    bendY = 0,
    spread = 0,
    toePitch = footPitch,
    yaw = 0,
  ) {
    const { upperLeg, lowerLeg, foot, toes, thigh, shin } = this.limbs[side]
    const { solver, root, target, pole, upper, lower } = this
    root.copy(this.hips.position).add(upperLeg.position)
    target.set(side * x, max(0, y), z)
    pole.set(side * spread, bendY, bendZ)
    solver.solve(root, target, pole, thigh, shin)
    this.segment(upper, root, solver.joint, 0)
    this.segment(lower, solver.joint, solver.end, 0)
    upperLeg.quaternion.copy(this.hips.quaternion).invert().multiply(upper)
    lowerLeg.quaternion.copy(upper).invert().multiply(lower)
    foot.quaternion
      .copy(lower)
      .invert()
      .multiply(this.rotation.setFromAxisAngle(Y, side * yaw))
      .multiply(this.rotation.setFromAxisAngle(X, footPitch))
    toes.quaternion.setFromAxisAngle(X, toePitch - footPitch)
  }

  // Roll around the ball of the foot without sliding the toes.
  planted(side: Side, x: number, toeZ: number, pitch = 0, lift = 0, spread = 0, yaw = 0) {
    const offset = this.limbs[side].toes.position
    const y = 0.0425 - offset.y * cos(pitch) + offset.z * sin(pitch)
    const z = toeZ - offset.y * sin(pitch) - offset.z * cos(pitch)
    this.leg(side, x, max(0.042, y) + max(0, lift), z, pitch, 1, 0, spread, 0, yaw)
  }

  arm(
    side: Side,
    x: number,
    y: number,
    z: number,
    outward: number,
    bendY: number,
    bendZ: number,
    handPitch: number,
    palmDown = false,
  ) {
    const { upperArm, lowerArm, hand, arm, forearm } = this.limbs[side]
    const { solver, root, target, pole, upper, lower } = this
    root.copy(this.shoulder)
    root.x = upperArm.position.x
    target.set(side * x, max(0.022, y), z)
    pole.set(side * outward, bendY, bendZ)
    solver.solve(root, target, pole, arm, forearm)
    this.segment(upper, root, solver.joint, side)
    this.segment(lower, solver.joint, solver.end, side)
    upperArm.quaternion.copy(this.chestRotation).invert().multiply(upper)
    lowerArm.quaternion.copy(upper).invert().multiply(lower)
    this.handRotation(hand, side, lower, handPitch, palmDown)
  }

  private handRotation(hand: Object3D, side: Side, forearm: Quaternion, pitch: number, palmDown: boolean) {
    hand.quaternion
      .copy(forearm)
      .invert()
      .multiply(this.rotation.setFromAxisAngle(X, pitch))
      .multiply(this.rotation.setFromAxisAngle(Z, -side * halfPi))
    if (palmDown) hand.quaternion.multiply(this.rotation.setFromAxisAngle(X, side * halfPi))
  }

  // Open-chain arms: forward elevation, lateral elevation and elbow flexion.
  reach(side: Side, pitch: number, spread: number, elbow = 0.09) {
    const { upperArm, lowerArm, hand } = this.limbs[side]
    upperArm.quaternion
      .copy(this.chestRotation)
      .invert()
      .multiply(this.rotation.setFromAxisAngle(X, pitch))
      .multiply(this.rotation.setFromAxisAngle(Z, side * (spread - halfPi)))
    lowerArm.quaternion.setFromAxisAngle(Y, -side * elbow)
    hand.quaternion.identity()
  }

  circle(side: Side, phase: number) {
    const { upperArm, lowerArm, hand } = this.limbs[side]
    upperArm.rotation.set(0, -side * 0.32 * sin(phase), side * 0.32 * cos(phase), 'YXZ')
    lowerArm.quaternion.setFromAxisAngle(Y, -side * 0.06)
    hand.quaternion.identity()
  }
}

export function createRig(model: Object3D) {
  return new Rig(model)
}

type Pose = (rig: Rig, phase: number, dt?: number) => void

function smooth(start: number, end: number, value: number) {
  const t = Math.min(1, max(0, (value - start) / (end - start)))
  return t * t * (3 - 2 * t)
}

const pulse = (phase: number) => 0.5 - 0.5 * cos(2 * PI * phase)
const wave = (phase: number) => sin(2 * PI * phase)

const lunge: Pose = (rig, phase) => {
  const offside = phase < 0.5 ? -1 : 1
  const travel = 1 - Math.abs(((phase * 4) % 2) - 1)
  const step = smooth(0, 0.84, travel)
  const depth = smooth(0.14, 0.91, travel)
  // Move the centre of mass back between the feet as the knees bend.
  const height = 0.933 - 0.085 * step - 0.242 * depth
  const z = 0.32 - 0.295 * step - 0.047 * depth
  rig.body(height, z, 0.19 * depth, 0.035 * depth, 0.13 * wave(2 * phase), 0.115 * depth)
  for (const side of sides) {
    if (side === offside) {
      rig.planted(side, 0.133, 0.452 - 1.156 * step, step, 0.078 * sin(PI * step))
    } else rig.planted(side, 0.133, 0.452)
    rig.arm(side, 0.147, height + 0.087, z - 0.063, 0.51, 0, -1, -1.36)
  }
}

const squat: Pose = (rig, phase) => {
  const depth = pulse(phase)
  rig.body(
    0.921 - 0.368 * depth,
    0.01 - 0.328 * depth,
    0.68 * depth,
    0.17 * depth,
    0.14 * wave(phase),
    0.6 * depth,
  )
  for (const side of sides) {
    rig.planted(side, 0.225, 0.161, 0, 0, 0.42, 0.17)
    rig.reach(side, -1.53 * depth, 0.09 * (1 - depth), 0.15)
  }
}

const plank: Pose = (rig, phase) => {
  // Incline the straight body from the planted toes to the shoulders.
  // Elbow and wrist heights allow for the thickness of the forearm and cuff.
  const ankleY = 0.174
  const ankleZ = -0.85
  const elbowY = 0.038
  const wristY = 0.029
  const leg = 0.854
  const torso = 0.428
  const upperArm = 0.293
  const forearm = 0.253
  const pitch = Math.acos((elbowY + upperArm - ankleY) / (leg + torso))
  const breath = wave(phase)
  rig.body(
    ankleY + leg * cos(pitch),
    ankleZ + leg * sin(pitch),
    pitch,
    pitch - 0.045 + 0.012 * breath,
    0.075 + 0.022 * breath,
  )
  const wristZ = rig.shoulder.z + Math.sqrt(forearm ** 2 - (elbowY - wristY) ** 2)
  for (const side of sides) {
    rig.leg(side, 0.095, ankleY, ankleZ, 1.59, 0, -1, 0, 0)
    rig.arm(side, 0.172, wristY, wristZ, 0, -1, 0, -halfPi + 0.06, true)
  }
}

function pushUp(kneeling: boolean): Pose {
  return (rig, phase) => {
    const drop = pulse(phase)
    const pitch = kneeling ? 0.967 + 0.38 * drop : 1.268 + 0.237 * drop
    const baseY = kneeling ? 0.065 : 0.174
    const baseZ = kneeling ? -0.351 : -0.767
    const length = kneeling ? 0.435 : 0.854
    rig.body(
      baseY + length * cos(pitch),
      baseZ + length * sin(pitch),
      pitch,
      pitch - 0.07,
      0.075 + 0.065 * wave(phase),
    )
    for (const side of sides) {
      // The pole points down, toward the mat, for a prone knee.
      if (kneeling) rig.leg(side, 0.095, 0.176, -0.757, 1.52, 0, -1, 0, 0)
      else rig.leg(side, 0.095, baseY, baseZ, 1.59, 0, -1, 0, 0)
      rig.arm(side, 0.268, 0.022, kneeling ? 0.373 : 0.425, 0.71, 0, -1, -halfPi, true)
    }
  }
}

const bridge: Pose = (rig, phase) => {
  const rise = pulse(phase)
  const slope = 0.735 * rise
  rig.body(
    0.157 + 0.428 * sin(slope),
    -0.286 + 0.428 * cos(slope),
    -halfPi - slope,
    -halfPi,
    0,
    -halfPi - slope,
    true,
  )
  for (const side of sides) {
    rig.leg(side, 0.134, 0.0852, 0.549, 0, 0, 1)
    rig.arm(side, 0.266, 0.022, 0.228, 1, -0.1, 0, -halfPi, true)
  }
}

const jack: Pose = (rig, phase) => {
  // Two 0.29 s flights, with knee flexion absorbing each landing.
  // Change stance width only while the feet are off the floor.
  const travel = 1 - Math.abs(phase * 2 - 1)
  const open = smooth(0.3, 0.7, travel)
  const jump = max(0, 1 - ((travel - 0.5) / 0.2) ** 2)
  const bend = 1 - smooth(0, 0.3, Math.min(travel, 1 - travel))
  const width = 0.101 + 0.293 * open
  const height = 0.0855 + Math.sqrt(0.85 ** 2 - (width - 0.095) ** 2)
  rig.body(height - 0.043 * bend + 0.103 * jump, 0, 0.04 * bend, 0, 0.11 * wave(phase * 2))
  for (const side of sides) {
    rig.leg(side, width, 0.0855 + 0.103 * jump, 0, 0.21 * jump, 1, 0, 0.4)
    rig.reach(side, 0, 0.1 + 2.96 * pulse(phase), 0.08)
  }
}

const deadBug: Pose = (rig, phase) => {
  const reach = pulse(phase * 2)
  const active = phase < 0.5 ? -1 : 1
  rig.body(0.157, 0.095, -halfPi, -halfPi, 0, -halfPi, true)
  for (const side of sides) {
    const amount = side === active ? reach : 0
    const thigh = halfPi * (1 - amount * 0.93)
    rig.leg(side, 0.095, 0.145 + 0.435 * sin(thigh), 0.515 + 0.435 * cos(thigh), -1.14, 0, 1)
    rig.reach(side, -PI - (side === active ? 0 : 1.44 * reach), 0.075)
  }
}

const birdDog: Pose = (rig, phase) => {
  const reach = pulse(phase * 2)
  const active = phase < 0.5 ? -1 : 1
  rig.body(0.497, -0.164, 1.411, 1.409, 0.035 + 0.062 * wave(phase * 2))
  for (const side of sides) {
    const amount = side === active ? reach : 0
    const thigh = amount * 1.55
    const shin = -0.274 * (1 - amount) - 0.22 * sin(PI * amount)
    const y = 0.497 - 0.435 * cos(thigh) - 0.42 * sin(shin)
    const z = -0.164 - 0.435 * sin(thigh) - 0.42 * cos(shin)
    rig.leg(side, 0.095, y, z, 1.53 + 1.18 * amount, 0, -1, 0, 2.71 * amount)
    const lift = side === active ? 0 : reach
    const angle = -lift * 1.59
    const wristY = rig.shoulder.y - 0.544 * cos(angle)
    const wristZ = rig.shoulder.z - 0.544 * sin(angle)
    rig.arm(side, 0.194, wristY, wristZ, 0.3, -lift, -1 + lift, -halfPi, true)
  }
}

const calfRaise: Pose = (rig, phase) => {
  const lift = pulse(phase)
  rig.body(0.936 + 0.062 * lift, 0.112 * lift, 0.022, 0, 0.08 * wave(phase))
  for (const side of sides) {
    rig.planted(side, 0.145, 0.132, 0.56 * lift)
    rig.reach(side, 0.04, 0.105, 0.145)
  }
}

const circles: Pose = (rig, phase) => {
  rig.body(0.931, 0, 0.022, 0, 0.045 * wave(phase))
  for (const side of sides) {
    rig.planted(side, 0.165, 0.132)
    rig.circle(side, 2 * PI * phase)
  }
}

const hinge: Pose = (rig, phase) => {
  const depth = pulse(phase)
  rig.body(
    0.932 - 0.068 * depth,
    -0.302 * depth,
    1.12 * depth,
    0.89 * depth,
    0.22 * wave(phase),
    1.04 * depth,
  )
  for (const side of sides) {
    rig.planted(side, 0.154, 0.132)
    rig.reach(side, 0.055, 0.09, 0.13)
  }
}

export const poses: Record<string, Pose> = {
  'reverse-lunge': lunge,
  squat,
  'push-up': pushUp(false),
  'glute-bridge': bridge,
  plank,
  'jumping-jack': jack,
  'dead-bug': deadBug,
  'bird-dog': birdDog,
  'calf-raise': calfRaise,
  'knee-push-up': pushUp(true),
  'arm-circle': circles,
  'hip-hinge': hinge,
}
