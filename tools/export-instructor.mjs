// Node 24+. Run "node tools/export-instructor.mjs [output.glb]" from the project root.
// Decode the shipping model and bake the same local bone transforms used by the app.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { AnimationMixer, Quaternion } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { exercises } from '../src/exercises.ts'

// Node type stripping supports these TypeScript sources. Resolve Vite's extensionless
// relative imports only while loading the pose registry.
const hooks = registerHooks({
  resolve(id, context, next) {
    return next(context.parentURL?.endsWith('.ts') && /^\.\.?\/[^.]+$/.test(id) ? id + '.ts' : id, context)
  },
})
const { createRig, poses } = await import('../src/engine/poses.ts')
hooks.deregister()

const input = fileURLToPath(new URL('../public/instructor.glb', import.meta.url))
const output = resolve(process.argv[2] ?? 'Prime50-instructor.glb')
assert.notEqual(output, input, 'Export to a new file to keep the runtime model intact.')
const source = await readFile(input)
const { scene, parser } = await new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(Uint8Array.from(source).buffer, '')
// Use the original JSON without loader-specific runtime flags such as isBone.
const doc = JSON.parse(source.toString('utf8', 20, 20 + source.readUInt32LE(12)))
assert(!doc.animations?.length, 'This file already has clips. Edit it directly to preserve them.')
const rig = createRig(scene)
const joints = doc.skins[0].joints.map((node) => {
  const bone = scene.getObjectByName(doc.nodes[node].name)
  assert(bone?.isBone, 'Expected joint ' + doc.nodes[node].name)
  return { node, bone }
})

// Keep the original primitive layout, weights, bind matrices, and vertex colors.
// Repack the *decoded* buffer views to avoid needing any compression extensions.
const buffers = []
let size = 0
function append(bytes) {
  const byteOffset = size
  const padding = (4 - (bytes.byteLength % 4)) % 4
  buffers.push(bytes, Buffer.alloc(padding))
  size += bytes.byteLength + padding
  return { buffer: 0, byteLength: bytes.byteLength, byteOffset }
}
const views = await parser.getDependencies('bufferView')
for (const [i, view] of doc.bufferViews.entries()) {
  assert.equal(views[i].byteLength, view.byteLength)
  Object.assign(view, append(Buffer.from(views[i])))
  delete view.extensions
}
assert((doc.extensionsUsed ?? []).every((name) => name === 'EXT_meshopt_compression'))
delete doc.extensionsRequired
delete doc.extensionsUsed

// glTF 2.0 has no standard object visibility flag. A separate mesh with a
// fully masked material can be edited independently and re-enabled via alpha.
const body = doc.meshes[0]
body.name = 'Instructor'
const tank = doc.materials.findIndex((material) => material.name === 'Tank')
if (tank !== -1) {
  const material = doc.materials[tank]
  material.alphaMode = 'MASK'
  material.pbrMetallicRoughness.baseColorFactor[3] = 0
  const primitives = body.primitives.filter((primitive) => primitive.material === tank)
  assert(primitives.length > 0)
  body.primitives = body.primitives.filter((primitive) => primitive.material !== tank)
  const name = 'Optional Tank'
  const mesh = doc.meshes.push({ name, primitives }) - 1
  const node = doc.nodes.push({ name, mesh, skin: 0 }) - 1
  doc.scenes[doc.scene ?? 0].nodes.push(node)
}

function accessor(type, values, count) {
  assert(values.every(Number.isFinite), 'Non-finite animation sample')
  const bufferView = doc.bufferViews.push(append(Buffer.from(values.buffer))) - 1
  const data = { bufferView, count, componentType: 5126, type }
  if (type === 'SCALAR') Object.assign(data, { min: [0], max: [values.at(-1)] })
  return doc.accessors.push(data) - 1
}

function bake({ id, cycleSec }) {
  // Include both loop boundaries and preserve the app's exact cycle duration.
  const steps = Math.ceil(60 * cycleSec)
  const count = steps + 1
  const times = Float32Array.from({ length: count }, (_, i) => (i * cycleSec) / steps)
  const rotations = joints.map(() => new Float32Array(4 * count))
  const hips = joints.find(({ bone }) => bone.name === 'Hips')
  const positions = new Float32Array(3 * count)
  const previous = new Quaternion()
  for (let i = 0; i <= steps; i++) {
    poses[id](rig, (i % steps) / steps, cycleSec / steps)
    hips.bone.position.toArray(positions, 3 * i)
    for (const [j, { bone }] of joints.entries()) {
      const q = bone.quaternion
      const samples = rotations[j]
      q.toArray(samples, 4 * i)
      // q and -q describe the same rotation. Keep the signs continuous so
      // editors that interpolate individual components take the short path.
      if (i && previous.fromArray(samples, 4 * (i - 1)).dot(q) < 0) {
        for (let k = 0; k < 4; k++) samples[4 * i + k] *= -1
      }
    }
  }
  const input = accessor('SCALAR', times, count)
  const channels = []
  const samplers = []
  function track(node, path, type, samples) {
    const output = accessor(type, samples, count)
    const sampler = samplers.push({ input, output, interpolation: 'LINEAR' }) - 1
    channels.push({ sampler, target: { node, path } })
  }
  track(hips.node, 'translation', 'VEC3', positions)
  joints.forEach(({ node }, i) => track(node, 'rotation', 'VEC4', rotations[i]))
  return { name: id, channels, samplers }
}
doc.animations = exercises.map(bake)
doc.asset.generator = 'Prime50 instructor exporter'
doc.buffers = [{ byteLength: size }]

function words(...values) {
  return Buffer.from(Uint32Array.from(values).buffer)
}
const json = Buffer.from(JSON.stringify(doc))
const pad = Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)
const jsonSize = json.length + pad.length
const glb = Buffer.concat([
  words(0x46546c67, 2, 28 + jsonSize + size),
  words(jsonSize, 0x4e4f534a),
  json,
  pad,
  words(size, 0x004e4942),
  ...buffers,
])

// Verify the exported file using a fresh loader without a Meshopt decoder.
// Compare sampled playback against each procedural loop before writing.
const result = await new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer, '')
assert.equal(result.animations.length, exercises.length)
const mixer = new AnimationMixer(result.scene)
for (const [i, clip] of result.animations.entries()) {
  const { id, cycleSec } = exercises[i]
  assert.equal(clip.name, id)
  assert(Math.abs(clip.duration - cycleSec) < 1e-5)
  const action = mixer.clipAction(clip).play()
  const times = clip.tracks[0].times
  for (const fraction of [0, 0.125, 0.37, 0.5, 0.75, 0.95]) {
    const frame = Math.floor(fraction * (times.length - 1))
    mixer.setTime(times[frame])
    poses[id](rig, frame / (times.length - 1), cycleSec / (times.length - 1))
    for (const { bone } of joints) {
      const actual = result.scene.getObjectByName(bone.name)
      const message = 'Playback mismatch for ' + id + ', joint ' + bone.name + ', frame ' + frame
      assert(actual.position.distanceTo(bone.position) < 1e-5, message)
      assert(actual.quaternion.clone().normalize().angleTo(bone.quaternion) < 1e-5, message)
    }
  }
  action.stop()
}
await writeFile(output, glb)
console.log('Verified and saved', doc.animations.length, 'clips in', output)
