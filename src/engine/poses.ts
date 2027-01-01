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
  // Plant the rear toes before the bottom of the descent. A shorter stride
  // lets the rear knee drop below the hip with the front shin nearly upright.
  const step = smooth(0, 0.63, travel)
  const depth = smooth(0.15, 0.95, travel)
  const height = 0.933 - 0.126 * step - 0.247 * depth
  const z = 0.34 - 0.234 * step - 0.171 * depth
  rig.body(height, z, 0.23 * depth, 0.035 * depth, 0.13 * wave(2 * phase), 0.16 * depth)
  for (const side of sides) {
    if (side === offside) {
      rig.planted(side, 0.129, 0.472 - 1.08 * step, 1.31 * step, 0.09 * sin(PI * step), 0.096 * (1 - step))
    } else rig.planted(side, 0.129, 0.472, 0, 0, 0.096)
    rig.arm(side, 0.147, height + 0.087, z - 0.063, 0.51, 0, -1, -1.36)
  }
}

const squat: Pose = (rig, phase) => {
  const depth = pulse(phase)
  // Sweep the thigh toward horizontal as the shin inclines. An arc keeps the
  // knees moving forward over the toes throughout descent.
  const thigh = 0.13 + 1.32 * depth
  const shin = 0.12 + 0.21 * depth
  const balance = sin(halfPi * depth)
  rig.body(
    0.0855 + 0.42 * cos(shin) + (0.431 - 0.014 * depth) * cos(thigh),
    0.42 * sin(shin) - 0.419 * sin(thigh),
    0.68 * balance,
    0.17 * balance,
    0.14 * wave(phase),
    0.6 * balance,
  )
  for (const side of sides) {
    rig.planted(side, 0.196, 0.132, 0, 0, 0.308 + 0.14 * (1 - depth), 0.185)
    rig.reach(side, -1.53 * balance, 0.09 * (1 - balance), 0.15)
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
    // Pivot about fixed knees, or roll forward over planted toes. This lets
    // the elbows track back while keeping the forearms close to vertical.
    const roll = 0.97 + 0.57 * drop
    const baseY = kneeling ? 0.057 : 0.0425 + 0.043 * cos(roll) + 0.132 * sin(roll)
    const baseZ = kneeling ? -0.351 : -0.813 + 0.043 * sin(roll) - 0.132 * cos(roll)
    const length = kneeling ? 0.435 : 0.8549
    const shoulderY = 0.544 - 0.299 * drop
    const pitch = Math.acos((shoulderY - baseY) / (length + 0.428))
    rig.body(
      baseY + length * cos(pitch),
      baseZ + length * sin(pitch),
      pitch,
      pitch - 0.07,
      0.075 + 0.065 * wave(phase),
    )
    for (const side of sides) {
      // The pole points down, toward the mat, for a prone knee.
      if (kneeling) {
        const ankleZ = baseZ - Math.sqrt(0.42 ** 2 - (0.176 - baseY) ** 2)
        rig.leg(side, 0.095, 0.176, ankleZ, 1.52, 0, -1, 0, 0)
      } else rig.leg(side, 0.095, baseY, baseZ, roll, 0, -1, 0, 0)
      rig.arm(side, 0.308, 0.022, kneeling ? 0.298 : 0.314, 0.64, 0, -1, -halfPi, true)
    }
  }
}

const bridge: Pose = (rig, phase) => {
  const rise = pulse(phase)
  // Roll onto the shoulder blades. At full extension the shoulders,
  // hips and knees form a line with both shins vertical.
  const shoulderY = 0.088 - 0.012 * rise
  const slope = 0.11 + 0.41 * rise
  rig.body(
    shoulderY + 0.428 * sin(slope),
    -0.286 + 0.428 * cos(slope),
    -halfPi - slope,
    -halfPi + 0.435 + 0.12 * rise,
    0,
    -halfPi - slope,
    true,
  )
  for (const side of sides) {
    rig.leg(side, 0.124, 0.0852, 0.464, 0, 0, 1)
    rig.arm(side, 0.266, 0.022, 0.232, 1, 0.56, 0, -halfPi, true)
  }
}

const jack: Pose = (rig, phase) => {
  // Two 0.29 s flights, with knee flexion absorbing each landing.
  // Change stance width only while the feet are off the floor.
  const travel = 1 - Math.abs(phase * 2 - 1)
  const open = smooth(0.3, 0.7, travel)
  const jump = max(0, 1 - ((travel - 0.5) / 0.2) ** 2)
  const bend = 1 - smooth(0, 0.3, Math.min(travel, 1 - travel))
  // Interpolate the takeoff/landing heights linearly so the hip follows a
  // ballistic arc even as the legs spread. Keep the shoes on the 89 cm mat.
  const flight = Math.min(1, max(0, (travel - 0.3) / 0.4))
  const width = 0.095 + 0.24 * open
  const reach = Math.sqrt(0.85 ** 2 - (width - 0.095) ** 2)
  const hip = 0.9355 - (0.85 - Math.sqrt(0.85 ** 2 - 0.24 ** 2)) * flight + 0.104 * jump
  rig.body(hip - 0.043 * bend, 0, 0.04 * bend, 0, 0.11 * wave(phase * 2))
  for (const side of sides) {
    rig.leg(side, width, hip - reach, 0, 0.21 * jump, 1, 0, 0.06 + 1.1 * open, 0.21 * jump, 0.24 * open)
    rig.reach(side, 0, 0.1 + 2.96 * pulse(phase), 0.08)
  }
}

const deadBug: Pose = (rig, phase) => {
  const reach = pulse(phase * 2)
  const active = phase < 0.5 ? -1 : 1
  // Rest the pelvis and upper back on the mat throughout the reach.
  const hipY = 0.135
  rig.body(hipY, 0.095, -halfPi - 0.11, -halfPi + 0.435, 0, -halfPi - 0.11, true)
  for (const side of sides) {
    const amount = side === active ? reach : 0
    const thigh = halfPi * (1 - amount * 0.93)
    rig.leg(side, 0.095, hipY + 0.435 * sin(thigh), 0.515 + 0.435 * cos(thigh), -1.14, 0, 1)
    rig.reach(side, -PI - (side === active ? 0 : 1.44 * reach), 0.075)
  }
}

const birdDog: Pose = (rig, phase) => {
  const reach = pulse(phase * 2)
  const active = phase < 0.5 ? -1 : 1
  const kneeY = 0.044
  const hipY = kneeY + 0.435
  const restingShin = -Math.asin((0.176 - kneeY) / 0.42)
  const pitch = Math.acos((0.565 - hipY) / 0.428)
  rig.body(hipY, -0.164, pitch, 1.409, 0.035 + 0.062 * wave(phase * 2))
  for (const side of sides) {
    const amount = side === active ? reach : 0
    const thigh = amount * 1.55
    const shin = restingShin * (1 - amount) - 0.22 * sin(PI * amount)
    const y = hipY - 0.435 * cos(thigh) - 0.42 * sin(shin)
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
  // Roll around the ball of the foot without pumping the knees for height.
  const pitch = 0.56 * lift
  const z = 0.112 * lift
  const ankleY = 0.0425 + 0.043 * cos(pitch) + 0.132 * sin(pitch)
  const ankleZ = 0.132 + 0.043 * sin(pitch) - 0.132 * cos(pitch)
  const height = ankleY + Math.sqrt(0.852 ** 2 - 0.05 ** 2 - (z - ankleZ) ** 2)
  rig.body(height, z, 0.022, 0, 0.08 * wave(phase))
  for (const side of sides) {
    rig.planted(side, 0.145, 0.132, pitch)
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
  // Hinge over soft knees, finishing with vertical shins.
  const thigh = 0.13 + 0.47 * depth
  rig.body(
    0.503 + 0.43 * cos(thigh),
    0.056 * (1 - depth) - 0.43 * sin(thigh),
    1.12 * depth,
    0.89 * depth,
    0.22 * wave(phase),
    1.04 * depth,
  )
  for (const side of sides) {
    rig.planted(side, 0.154, 0.132, 0, 0, 0.156)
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
