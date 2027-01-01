# Editing Prime50’s visuals

Start with **Prime50-instructor.blend** for Blender, **Prime50-instructor.glb** for a 3D tool that understands animated glTF 2.0, or **Prime50-source.zip** for a coding assistant. The source includes the studio and interface. The Blender scene and GLB contain the instructor, wardrobe and all 12 motion loops. Keep your original files and make changes on a branch.

## Choose a workflow

| Goal | Start here | Keep intact |
| --- | --- | --- |
| Change the face, hair, body, clothes or shoes | Edit the mesh and materials in Blender | Armature, skin weights, vertex colors and material names |
| Refine a demonstration | Edit the corresponding Action in Blender or change its function in `src/engine/poses.ts` | Exercise ID, planted contacts, alternating sides and loop seam |
| Design a new instructor | Generate or model a character, then bind it to the supplied armature in Blender | Rest pose, joint centers and scale, or retarget all 12 Actions |
| Redesign the room | Replace `public/studio.webp` and adjust `src/engine/studio.ts` | The background is a flat image. The mat, lighting and shadows are rendered live. |
| Change framing, speed or starting pose | Edit `src/engine/draw.ts` and `src/exercises.ts` | `cameraPreset`, `frameHeight`, `cycleSec` and `previewPhase` control playback and thumbnails |
| Redesign screens and controls | Edit `src/app.css`, `src/main.tsx`, `src/Pages.tsx`, `src/Player.tsx`, `src/StudioView.tsx` and `src/ui.tsx` | Keep exercise IDs, saved progress, timer controls and accessibility labels stable |
| Add locker options | Edit `src/progress.ts` and the material mapping in `src/engine/live.ts` | Existing outfit and shoe IDs link to saved selections |

## Adding an optional animation set

Only `default` ships today. It owns the existing GLB, room, posters, UI colors, transition easing and two countdown frequencies. Keep these files in place when adding a temporary set. The procedural rig supports all 12 motions without storing individual frames.

1. In `src/packs/registry.ts`, describe the character with a `Persona` containing a stable `personaId`, positive integer `version`, and optional `model` and `posters` overrides. Poster keys are exercise IDs. Keep the rig compatible with the existing movements or embed your animations in the GLB. Embed all textures and buffers.
2. Describe the presentation with a `Theme` containing a unique `themeId`, `name` and `version`. You can reuse a persona across themes or leave it out to keep the default instructor. Optional fields include `studio`, CSS `tokens` (including `easing`) and `sound` (`tickHz` and `goHz`). Use Locker colors for routine clothing changes.
3. Use lowercase letters, digits and hyphens for IDs. Put character files in `public/packs/<personaId>/v<version>/` and room assets in `public/packs/<themeId>/v<version>/`. Use paths relative to these directories and increment the corresponding version whenever its assets change. Omitted values inherit Default. Keep optional files under `public/packs/` so they stay out of the installation download.
4. Append `definePack(theme)` to the `packs` array after `defaultPack`. Settings will show **Animation set**. No player, timer, service worker or persistence edits are needed.
5. Run `npm run check`. Every registered model gets the same mat, camera and draw call checks. Every set gets the same orientation, reduced motion and control checks. The local browser suite also simulates slow and corrupt downloads using copies of the original assets. Check actual frame rate, memory, orbit controls, shadows and garment fit on the target iPhone before releasing a new model.

**Lifetime and fallback.** The app stages only new assets in a versioned Cache Storage bucket. It decodes images and checks the rig before switching the shared canvas. An unknown ID, failed download, unavailable storage or invalid model returns to Default. The selected ID stays in memory. Hiding or leaving the page cancels pending downloads, restores Default and releases temporary resources. Restarting also clears abandoned buckets. Workout progress and Locker selections are independent. An optional set that needs downloads requires a connection on each new visit.

## Edit and export in Blender

1. Open a copy of the supplied project in Blender 4.3 or later. It opens at the bottom of a reverse lunge. Select the armature and choose an Action in the bottom editor. Toggle viewport overlays to see bones. Set the preview range to that Action’s length when looping it. The scene runs at 60 fps.
2. Keep the rig and skin attached. Use Material Preview to see vertex colors. The separate **Optional Tank** is hidden. Use the eye in the Outliner to preview it. If editing the GLB directly, its Tank material starts with alpha zero.
3. Edit the keyframes or use a control rig and bake the result back to the deform bones. A loop starts and ends in the same pose. Include both sides in a single alternating move. Preserve planted hands, toes, knees and elbows. Check side and front views through the whole motion.
4. Choose **File → Export → glTF 2.0** and **glTF Binary (.glb)**. Include skinning, materials, vertex colors and animations. Leave **Visible Objects** and **Selected Objects** filters off so the hidden tank is included. Use **Actions** mode and turn off **Sampling Animations** (Always Sample Animations) for these already baked keys. This keeps fractional frames such as the end of Jumping Jack. These settings were tested with Blender 4.3.2.
5. Export to a new file, for example `candidate.glb`. Keep the .blend as your editable master. Only the GLB goes in the app.

## How playback works

The installed model in `public/instructor.glb` starts with a compact rig. The default motion is generated in TypeScript. The kit contains a portable copy with those movements baked into editable tracks. **An embedded clip overrides the built-in motion with the same ID.** Changes in `poses.ts` affect only moves without a matching clip. To override just one move, export that Action with the original compatible rig and omit the other Actions. To resume procedural animation, remove the corresponding clip.

Use these exact, case-sensitive names. The app maps one clip to one full cycle at the duration in `src/exercises.ts`. Pause and half speed work with both motion sources.

| Action | Seconds | Action | Seconds |
| --- | ---: | --- | ---: |
| `reverse-lunge` | 7.6 | `squat` | 4 |
| `push-up` | 3.8 | `knee-push-up` | 3.8 |
| `plank` | 4.8 | `glute-bridge` | 4.4 |
| `dead-bug` | 8 | `bird-dog` | 8 |
| `jumping-jack` | 1.46 | `calf-raise` | 3.6 |
| `arm-circle` | 2.3 | `hip-hinge` | 4 |

For the procedural fallback, keep the 20 bones, names, parenting, T-pose, identity rest rotations and original segment lengths. The exported glTF uses metres with +Y up, +Z forward and the mat at y = 0. Blender converts axes on import and export. Keep the character centered on the mat. For a different rig, transfer the motions to the new skeleton (retargeting), bake **all** the clips, then update the anatomical tests for its joint names and proportions. A differently proportioned character needs its contacts and framing checked again.

Use standard glTF materials and embed any images. The app recolors **Top**, **Leggings**, **Shoes** and **Tank** from the Locker, and also toggles Tank visibility. Use neutral base textures where recoloring is intended. **Skin**, **Eyes** and **Hair** keep their own colors. If you change the default palette, update the Locker defaults as well. The loader supports uncompressed GLB and Meshopt. Keep the full offline build within 6 MiB.

## Test a candidate and publish

Use Node.js 24 inside the source folder. The first check below uses the candidate without touching the model in the app. It checks geometry and motion. Browser review is still needed for materials and clothing.

```sh
npm ci
PRIME50_INSTRUCTOR=./candidate.glb npm test
```

To update the **default** set, copy the checked candidate to `public/instructor.glb` on your branch. For an optional set, follow the registration steps above and keep the original model and posters intact. Run `npm run dev -- --port 5173 --strictPort`. Review every exercise, camera, speed and outfit. Check for floating supports, sliding feet, intersections and a jump when a loop restarts. To regenerate the **default** posters and verify the build, run the following in a second terminal with ImageMagick installed.

```sh
npx playwright install --with-deps chromium --only-shell
node tools/capture.mjs
npm run check
```

The capture step refreshes `public/moves/*.webp` for library cards and devices without 3D. Commit the GLB, posters and any code changes together. The existing GitHub workflow tests pushes to main, deploys to Cloudflare Pages and retests the live app. Close old tabs and reopen online to pick up a new offline version.

## Rebuild the editor kit from the original rig

Use these commands on the original procedural version after `npm ci`. The exporter decodes the original mesh, samples each loop at about 60 Hz and checks bone playback before writing. If the GLB already includes authored clips, edit it directly. Running `tools/model.py` regenerates the original design and cannot preserve hand edits.

```sh
npm run export:instructor
blender --background --factory-startup --python-exit-code 1 \
  --python tools/open-instructor.py -- Prime50-instructor.glb Prime50-instructor.blend
```

## Brief for another AI tool

Give a 3D editor the animated GLB or Blender project and your visual reference. If a tool only generates a static mesh, use Blender to transfer weights, fix deformation around joints and attach the animations. For motion capture, retarget a recording you have permission to use and correct contacts before exporting. A still image or video alone cannot drive the rotatable instructor. Give a coding assistant the source ZIP and this guide for changes to the whole app. No account credentials or deployment secrets are needed for design work.

> Redesign the Prime50 visuals using my reference. Preserve the 20-bone armature, skin weights, seven named materials, optional tank, scale and all 12 exercise IDs. Keep forearm plank on the elbows. Check grounded contacts and the loop seam in each exercise. Deliver a self-contained glTF 2.0 binary, editable source and previews. For app changes, preserve timer behavior, saved progress, Locker unlocks, camera controls and offline use. Regenerate the posters and run the test suite.
