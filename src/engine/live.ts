import type { outfits } from '../progress'
import { Timer } from 'three/webgpu'
import type { CameraPreset, Exercise } from '../exercises'
import { draw } from './draw'
import { loadStudio, type Studio } from './studio'

export interface Preview {
  move: Exercise
  camera: CameraPreset
  speed: number
  outfit: (typeof outfits)[number]
  view: number
  shoes: string
}
let singleton: Promise<Studio> | undefined
let ready: Studio | undefined
function getStudio() {
  return (singleton ??= loadStudio().then((studio) => {
    ready = studio
    return studio
  }))
}

export async function prepareInstructor(url: string): Promise<{ activate(): void; dispose(): void }> {
  return (await getStudio()).prepare(url)
}

export function restoreInstructor(): void {
  ready?.restore()
}

export async function mount(host: HTMLElement, options: Preview, signal: AbortSignal) {
  const studio = await getStudio()
  if (signal.aborted) return
  const { canvas, controls } = studio
  let materials = studio.materials
  host.append(canvas)
  const timer = new Timer()
  timer.connect(document)
  let rendered = -Infinity
  let frame = 0,
    phase = options.move.previewPhase
  let dirty = true,
    refit = true,
    visible = true
  let last: Preview | undefined
  const invalidate = () => {
    dirty = true
  }
  const resize = new ResizeObserver(() => {
    refit = true
  })
  resize.observe(host)
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    timer.reset()
  })
  observer.observe(host)
  controls.addEventListener('change', invalidate)
  function animate(now = performance.now()) {
    frame = requestAnimationFrame(animate)
    if (now - rendered < 15 && materials === studio.materials) return
    rendered = now
    timer.update()
    if (!visible || document.hidden || !host.clientWidth || !host.clientHeight) return
    const { move, camera, speed, outfit, shoes } = options
    if (move !== last?.move) {
      phase = move.previewPhase
      refit = true
    }
    if (camera !== last?.camera || options.view !== last?.view) refit = true
    // A staged model can become active while paused. Reapply the Locker
    // and redraw at the current phase without resetting the orbit camera.
    if (materials !== studio.materials || outfit !== last?.outfit || shoes !== last?.shoes) {
      materials = studio.materials
      materials.Top?.color.set(outfit.color)
      if (materials.Tank) materials.Tank.visible = outfit.tank
      materials.Tank?.color.set(outfit.color)
      materials.Leggings?.color.set(outfit.leggings)
      materials.Shoes?.color.set(shoes)
      dirty = true
    }
    if (!speed && !dirty && !refit) return
    const dt = Math.min(0.25, timer.getDelta()) * speed
    phase = (phase + dt / move.cycleSec) % 1
    draw(studio, move, phase, camera, host.clientWidth, host.clientHeight, false, refit, dt)
    dirty = refit = false
    if (
      !last ||
      last.move !== move ||
      last.camera !== camera ||
      last.view !== options.view ||
      last.outfit !== outfit ||
      last.shoes !== shoes
    )
      last = { ...options }
  }
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      observer.disconnect()
      timer.dispose()
      controls.removeEventListener('change', invalidate)
      canvas.remove()
    },
    { once: true },
  )
  animate()
}
