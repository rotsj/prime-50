import { readFileSync } from 'node:fs'
import { Texture, Vector3 } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { createMotion } from './motion'
import { defaultPack } from '../packs/registry'

// Check the same clip selection and rig used by the app. A candidate export
// can be checked without replacing the production asset.
export async function testInstructor(path = process.env.PRIME50_INSTRUCTOR || 'public' + defaultPack.model) {
  const bytes = readFileSync(path)
  const { scene: model, animations } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    // Node has no image decoder. Leave texture rendering to the browser suite.
    .register(() => ({ name: 'GeometryOnly', loadTexture: async () => new Texture() }))
    .parseAsync(Uint8Array.from(bytes).buffer, '')
  const pose = createMotion(model, animations)
  // Interpolation between 60 Hz keys can move an anchor by a few hundredths
  // of a millimetre. Keep stricter bounds for analytically solved poses.
  const baked = new Set(animations.map((clip) => clip.name))
  function sample(id: string, phase: number) {
    pose(id, phase)
    model.updateMatrixWorld(true)
  }
  function position(name: string) {
    return model.getObjectByName(name)!.getWorldPosition(new Vector3())
  }
  return { model, sample, position, baked }
}
