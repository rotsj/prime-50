# Prime50

An installable, offline-first calisthenics studio for general fitness. The 12 exercises include strength, mobility and core work. Try **Workouts → Gentle start** for a short circuit or **Full body** for two rounds in 15:40. Each exercise has three form cues and an easier variation.

## Running locally

Use Node.js 24 and npm. The model, fonts, posters and studio background ship with the app.

```sh
npm ci
npm run dev
```

For a production build, run `npm run build` then `npm run preview`. Only the production build registers the service worker. Open the HTTPS site in iPhone Safari and choose Share → Add to Home Screen. Let the first online visit finish caching before going offline. A new snapshot activates after the old tabs close.

## Training and privacy

- Choose an exercise and set its duration in five-second increments. Drag to rotate the instructor. Choose a preset to reset the camera. Reduced motion starts the library preview paused.
- Use the list-plus button to put a move into **My workout**. The saved plan starts with Reverse Lunge. Select 1–10 moves and 1–5 rounds. The displayed time excludes the five-second preparation and final rest. A preset routine replaces the saved plan.
- Start at a comfortable pace. Warm up and use extra recovery as needed. The player pauses when hidden. The countdown and optional beeps continue to work if the browser lacks a screen wake lock. With neither WebGPU nor WebGL2 the app shows a still demonstration.
- Completing at least one full interval earns a session. Skips and partial intervals earn no credit. Active seconds divided by three, rounded up per session, give XP. Each 100 XP adds a level. The Locker unlocks outfit and shoe choices as lifetime XP rises.
- Goals count sessions Monday through Sunday. Streaks count consecutive local calendar days of training, including a streak through yesterday. Take rest days whenever needed.
- The current routine, bookmarks, preferences and history live only in local storage on this device. No account, analytics, backend, or cloud sync. Clearing browser data or OS eviction can remove progress. The app warns if a save fails.

## Tests

```sh
npx playwright install --with-deps chromium --only-shell
npm run check
```

`npm test` runs Vitest on the interval engine, progression, persistence, IK, rig contacts, animation loops and the actual compressed model. `npm run build` type-checks and builds the app with Vite. `npm run test:e2e` starts a preview of that build and runs Playwright on desktop and a 440 × 956 mobile viewport, including offline navigation. Local Linux tests use /usr/bin/chromium when available. CI uses the pinned Playwright browser.

Check safe areas in standalone Safari, WebGPU frame time, thermal behavior, audio and wake lock on a physical iPhone before relying on the performance targets in spec.md.

## Cloudflare Pages

The **Prime50** GitHub Actions workflow verifies pull requests, pushes to main and manual runs. A successful main run saves the tested static `dist/` artifact. Publication is skipped until both repository secrets exist.

| Actions secret | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare token scoped to the target account with Cloudflare Pages Edit |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |

After adding the secrets, use **Actions → Prime50 → Run workflow** on main. The deployment job creates the Direct Upload Pages project `prime-50` if missing and deploys the tested artifact with Wrangler. After publishing, the workflow waits for the production URL to serve the tested service worker, then repeats the browser checks against that URL. Use a single deployment path to avoid duplicate builds. No Pages Functions, Workers, KV or database are required. The build outputs static files at the site root with a versioned offline cache and `_headers`. The app and service worker expect a root URL.

## Changing the visuals

The original instructor, posters and room belong to the **Default** animation set. Prime50 starts and resumes on Default, including offline. Animation sets are temporary. Workouts, bookmarks, sound preferences and earned Locker choices remain saved. Settings shows the animation selector only when another set has been registered. See [Adding an optional animation set](VISUALS.md#adding-an-optional-animation-set) for asset paths, versioning and tests.

See [Editing Prime50’s visuals](VISUALS.md) to work in Blender or another 3D tool. Run `npm run export:instructor` on the original rig to bake all 12 procedural loops into an editable GLB. The app plays embedded clips by exercise ID and uses the built-in motion for any missing clips on a compatible rig. Check an edited file with `PRIME50_INSTRUCTOR=./candidate.glb npm test` before replacing the app asset.

## Extending the exercises

1. Add a stable ID to `src/exercises.ts`, with category, timing, coaching, camera preset, preview phase and maximum standing or floor height. The UI derives filters from the registry.
2. Implement the corresponding loop in `src/engine/poses.ts`. Phase runs from 0 to 1. Coordinates are in metres with +Y up, +Z forward and the mat at y = 0. Keep joint targets and sole or palm offsets grounded. Other training types can use the same timed plans and progression code.
3. With the Vite dev server running on port 5173, run `node tools/capture.mjs` to regenerate the WebP posters using Chromium and ImageMagick. Run the tests and verify side, front and three-quarter views.

The instructor is an original skinned mesh with vertex shading and a removable tank. The studio uses Three.js r188, WebGPURenderer, TSL, OrbitControls and a single reparented canvas. To rebuild the optional source asset, install Python with NumPy and SciPy, then run

```sh
python tools/model.py instructor.raw.glb
npx gltfpack -i instructor.raw.glb -o public/instructor.glb -c -kn -km -noq
```

The studio background is generated artwork. Bundled library and font notices are in `public/NOTICE.txt`.
