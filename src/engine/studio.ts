import * as T from 'three/webgpu'
import { createMotion, validateMotion } from './motion'
import { defaultPack } from '../packs/registry'
import { normalView, positionViewDirection, color, float } from 'three/tsl'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export type Studio = Awaited<ReturnType<typeof loadStudio>>

// A pack is a standalone GLB. Inspect references before GLTFLoader resolves
// any buffers or images, including relative URLs and foreign blob URLs.
async function loadPack(url: string) {
  if (!url.startsWith('blob:')) throw new Error('Expected a local instructor file')
  const manager = new T.LoadingManager()
  let failed = false
  manager.onError = () => {
    failed = true
  }
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
  loader.register(({ json }) => {
    for (const resource of [...(json.buffers ?? []), ...(json.images ?? [])]) {
      if (resource.uri !== undefined && !resource.uri.startsWith('data:')) {
        throw new Error('Embed all textures and buffers in the instructor GLB')
      }
    }
    return { name: 'EmbeddedResources' }
  })
  const gltf = await loader.loadAsync(url)
  // GLTFLoader can recover from bad images by dropping individual textures.
  if (failed) {
    disposeModel(gltf.scene)
    throw new Error('Could not decode an instructor texture')
  }
  return gltf
}

function disposeModel(model: T.Group) {
  const resources = new Set<{ dispose(): void }>()
  const images = new Set<ImageBitmap>()
  model.traverse((node) => {
    if (node instanceof T.SkinnedMesh) resources.add(node.skeleton)
    if (!(node instanceof T.Mesh)) return
    resources.add(node.geometry)
    for (const material of [node.material].flat()) {
      resources.add(material)
      for (const value of Object.values(material)) {
        if (!(value instanceof T.Texture)) continue
        resources.add(value)
        if (typeof ImageBitmap !== 'undefined' && value.image instanceof ImageBitmap) images.add(value.image)
      }
    }
  })
  resources.forEach((resource) => resource.dispose())
  images.forEach((image) => image.close())
}

function instructor(renderer: T.WebGPURenderer, { scene: model, animations }: GLTF) {
  const pose = createMotion(model, animations)
  const materials: Record<string, T.MeshStandardNodeMaterial> = {}
  model.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    o.frustumCulled = false
    // Keep imported PBR properties, including textures and alpha masks.
    const mat = renderer.library.fromMaterial(o.material) as T.MeshStandardNodeMaterial
    // A soft warm rim keeps the edge of the fabric readable in profile.
    if (['Top', 'Leggings', 'Accent', 'Hair'].includes(mat.name)) {
      const rim = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(4)
      mat.emissiveNode = color(0xffdfb8).mul(rim).mul(0.11)
    }
    o.material = mat
    materials[mat.name] = mat
    o.castShadow = mat.name !== 'Tank'
    if (mat.name === 'Tank') {
      // The editor export masks the optional layer until the Locker equips it.
      mat.opacity = 1
      mat.visible = false
    }
  })
  return { model, pose, materials }
}

export async function loadStudio() {
  const renderer = new T.WebGPURenderer({ alpha: true, antialias: true })
  const canvas = renderer.domElement
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const [gltf] = await Promise.all([loader.loadAsync(defaultPack.model), renderer.init()])
  const resident = instructor(renderer, gltf)
  let current = resident
  const scene = new T.Scene()

  function select(next: typeof resident) {
    if (next === current) return
    scene.remove(current.model)
    current = next
    scene.add(current.model)
  }
  async function prepare(url: string) {
    const candidate = await loadPack(url)
    try {
      const prepared = instructor(renderer, candidate)
      validateMotion(prepared.model, prepared.pose)
      let disposed = false
      return {
        activate() {
          if (disposed) throw new Error('Instructor is no longer available')
          select(prepared)
        },
        dispose() {
          if (disposed) return
          if (current === prepared) select(resident)
          disposeModel(prepared.model)
          disposed = true
        },
      }
    } catch (error) {
      disposeModel(candidate.scene)
      throw error
    }
  }
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 30)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.enableZoom = false
  controls.minPolarAngle = Math.PI / 3
  controls.maxPolarAngle = Math.PI / 2 - 0.015
  const mat = new T.Mesh(
    new RoundedBoxGeometry(0.89, 0.026, 2.52, 4, 0.013),
    new T.MeshStandardMaterial({ color: 0x36333a, roughness: 0.93 }),
  )
  mat.position.y = -0.013
  mat.receiveShadow = true
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const key = new T.DirectionalLight(0xffeed9, 2.15)
  key.position.set(-2.2, 4.7, 2.8)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.1, far: 12 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.0002
  key.shadow.normalBias = 0.002
  key.shadow.radius = 6
  const fill = new T.HemisphereLight(0xfffaff, 0xffd5bc, 1.7)
  const back = new T.DirectionalLight(0xffe6c6, 2.7)
  back.position.set(1, 2, -3)
  scene.add(key, fill, back, resident.model, mat)
  // Contact gradient underneath the mat, transparent beyond its perimeter.
  const shadowCanvas = document.createElement('canvas')
  shadowCanvas.width = 512
  shadowCanvas.height = 256
  const ctx = shadowCanvas.getContext('2d')!
  ctx.fillStyle = '#27190f'
  ctx.shadowColor = '#27190f'
  ctx.shadowBlur = 10
  ctx.fillRect(29, 48, 454, 160)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(2.84, 1.42),
    new T.MeshBasicMaterial({
      transparent: true,
      map: new T.CanvasTexture(shadowCanvas),
      opacity: 0.53,
      depthWrite: false,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.rotation.z = Math.PI / 2
  shadow.position.set(0.01, -0.026, -0.008)
  scene.add(shadow)
  function frame(width: number, height: number, size: number, center: number, yaw: number, tilt: number) {
    renderer.setSize(width, height, false)
    const w = (size * width) / height
    Object.assign(camera, { top: size / 2, bottom: -size / 2, left: -w / 2, right: w / 2 })
    camera.updateProjectionMatrix()
    controls.target.set(0, center, 0)
    camera.position.set(6 * Math.sin(yaw), center + 6 * Math.tan(tilt), 6 * Math.cos(yaw))
    controls.update()
  }
  return {
    canvas,
    controls,
    frame,
    prepare,
    get model() {
      return current.model
    },
    get pose() {
      return current.pose
    },
    get materials() {
      return current.materials
    },
    restore: () => select(resident),
    render: () => renderer.render(scene, camera),
  }
}
