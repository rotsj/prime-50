Prime50 Calisthenics — Mobile PWA Technical Specification (v2.0)
Target Device: iPhone 17 Pro Max (440 × 956 CSS px, 3× DPR, Dynamic Island, iOS Safari Standalone PWA)
Hosting Target: Cloudflare Pages Free Tier (Static Assets Only)
3D Rendering Engine: Three.js ⁠r188⁠ ⁠WebGPURenderer⁠ + TSL (with automatic WebGL2 fallback)
1. Architecture & Hosting Constraints
Cloudflare Pages Free provides unlimited static requests and bandwidth, up to 20,000 files per site, a 25 MiB per-file limit, and 500 builds/month. Because Pages Functions draw on the Workers free quota (100,000 requests/day, 10 ms CPU/request), Prime50 v2.0 is strictly 100% static client-side—zero backend functions, zero database cost, and zero cold starts.
Constraint
Cloudflare Free Limit
Prime50 v2.0 Budget
Max single file size
25 MiB
~3–6 MiB per Draco/Meshopt .glb character/asset
Total static bundle
20,000 files
~25–35 files (JS modules, CSS, icons, 1 .glb, HDRI)
Bandwidth / Requests
Unmetered (static)
Cached locally via Service Worker after first visit
Deployment retention
30 days + last 100 deploys
Use custom domain or production branch URL

2. 3D Rendering Engine Selection
The most advanced client-side 3D engine that fits zero-cost static hosting and modern iOS Safari is Three.js ⁠r188⁠ using ⁠WebGPURenderer⁠:
￼ Native WebGPU with WebGL2 Fallback: WebGPU is supported across all four major browsers (86%+ global support). ⁠WebGPURenderer⁠ initializes automatically inside the animation loop (no deprecated ⁠renderAsync()⁠ calls) and falls back seamlessly to WebGL2 on older browsers.
￼ Unified Shaders via TSL (Three Shader Language): Write custom athletic skin/fabric roughness or subtle rim-lighting shaders once in TSL; Three.js compiles them to WGSL (WebGPU) or GLSL (WebGL2).
￼ Modern ⁠r188⁠ API Conventions: Use ⁠Timer⁠ instead of deprecated ⁠Clock⁠, ⁠RenderPipeline⁠ instead of ⁠PostProcessing⁠, and ⁠PCFShadowMap⁠ (soft shadows are now built into ⁠PCFShadowMap⁠, and ⁠PCFSoftShadowMap⁠ was removed for ⁠WebGPURenderer⁠).
￼ Memory & Thermal Efficiency on Mobile:
￼ Cap pixel ratio: ⁠renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))⁠ rather than native ⁠3x⁠ to prevent overheating and battery drain during 20-minute workouts.
￼ Rely on ⁠r184+⁠ per-frame allocation optimizations so 60 fps animation doesn't trigger garbage-collection stutters on Mobile Safari.
3. Character & Biomechanics Upgrade Path
Procedural capsules look robotic. To make the instructor genuinely human while staying well inside the 25 MiB Cloudflare limit:
1. Rigged Mesh (⁠.glb⁠): Export an athletic female humanoid mesh (standard Mixamo/Humanoid skeleton hierarchy) compressed with Meshopt/Draco and KTX2/Basis textures (~2–5 MiB total).
2. Modular Procedural + IK Layer (⁠js/engine/ik.js⁠ & ⁠poses.js⁠):
￼ Drive the ⁠.glb⁠ skeleton's bones directly via 2-bone analytical IK for grounded limbs (hands in push-ups/planks, feet in squats/lunges/bridges).
￼ Hard Floor-Plane Clamping (⁠y = 0⁠): Every grounded effector target is clamped to ⁠y >= 0.0⁠ (with mesh sole/palm offset) so body parts cannot clip through the exercise mat.
￼ Center-of-Mass (CoM) Balance Solver: For standing exercises (squats, reverse lunges), shift the pelvis Z-position rearward as knee flexion increases while pitching the torso forward (~30–40°) and extending arms anteriorly as a counterbalance.
3. Optional Pre-Baked Clips: Later, you can drop ⁠.glb⁠ mocap clips into ⁠assets/anims/⁠ and cross-fade them with ⁠AnimationMixer⁠, keeping each clip under 300 KB.
4. Repository Structure
5. Key Mobile PWA & Cloudflare Configs
⁠_headers⁠ (Cloudflare Pages Edge Caching)
iOS Standalone Viewport (⁠index.html⁠ + ⁠css/app.css⁠)
￼ ⁠<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />⁠
￼ ⁠<meta name="apple-mobile-web-app-capable" content="yes" />⁠
￼ ⁠<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />⁠
￼ CSS safe areas: ⁠padding-top: env(safe-area-inset-top, 62px)⁠ and ⁠padding-bottom: env(safe-area-inset-bottom, 34px)⁠ on ⁠100dvh⁠ true-black (⁠#000000⁠) background so the Dynamic Island blends cleanly.
Single Reused Canvas Architecture
Mobile Safari limits active WebGL/WebGPU contexts. Mount one ⁠<canvas>⁠ created by ⁠engine/scene.js⁠ and reparent its container DOM node between the Library inspector card and the full-screen Guided Player overlay instead of creating multiple renderers.
Runtime Guardrails
￼ Screen Wake Lock: Call ⁠navigator.wakeLock.request('screen')⁠ when entering the Guided Player; release on exit or ⁠visibilitychange⁠.
￼ Audio Unlock: Create/resume the ⁠AudioContext⁠ inside the ⁠click⁠/⁠pointerdown⁠ handler of Start Workout.
￼ Persistence: Store only compact JSON (⁠selectedIds⁠, ⁠rounds⁠, ⁠workSec⁠, ⁠restSec⁠, ⁠history[]⁠) in ⁠localStorage⁠ to stay resilient against iOS storage eviction.
6. Functional Spec & Data Schema
Exercise Registry (⁠js/data/exercises.js⁠)
Each exercise defines:
￼ ⁠id⁠: string (maps 1:1 to ⁠poses[id](rig, phase, dt)⁠)
￼ ⁠name⁠, ⁠category⁠ (⁠Lower Body⁠ | ⁠Upper Body⁠ | ⁠Core⁠ | ⁠Mobility⁠)
￼ ⁠defaultWorkSec⁠ (30–45s), ⁠defaultRestSec⁠ (15–20s)
￼ ⁠cues[]⁠: 3 concise form cues
￼ ⁠easier⁠: Joint-friendly regression (e.g., incline push-up, chair squat)
￼ ⁠cameraPreset⁠: ⁠'side' | 'front' | 'threeQuarter'⁠
Core User Flows
1. Routine Builder: Toggle 5–10 exercises, reorder via touch controls, choose Rounds (2–3) and Interval Preset (⁠30/15⁠, ⁠40/20⁠, ⁠45/15⁠). Displays live total workout duration (target: 15–20 min).
2. Library & 3D Form Inspector: Tap any move to load it onto the single 3D canvas with ⁠OrbitControls⁠, Side / Front / 3/4 camera buttons, and a 1.0× / 0.5× Slow Motion toggle.
3. Guided Player: Full-screen 3D animation, circular SVG countdown ring, current/next exercise badge, Pause/Skip controls, and synthesized Web Audio countdown ticks (3–2–1–Go).
7. Performance Budgets (iPhone 17 Pro Max)
Metric
Target
Frame Rate
Locked 60 fps (capped DPR ≤ 2)
Draw Calls
≤ 15 per frame (1 skinned mesh + mat + floor shadow)
GPU Memory
≤ 120 MB (avoiding Safari tab eviction)
Initial Payload
≤ 6 MiB (cached offline on first launch via sw.js)
Workout Battery Impact
Low-to-moderate (no post-processing bloom/SSAO)

8. Deployment Workflow
1. Push repository to GitHub (⁠main⁠ branch).
2. Connect repo in Cloudflare Dashboard → Pages → Create a project with no build command and output directory set to ⁠/⁠ (root).
3. Open the assigned HTTPS URL in Safari on your iPhone 17 Pro Max → Share → Add to Home Screen.