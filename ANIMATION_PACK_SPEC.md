# Prime50 visual and animation pack specification

Use this file to add one or more selectable sets to an existing Prime50 checkout. A **set** is one entry in **Settings → Animation set**. Each entry combines a theme, a persona and its own rewards. A theme controls the room, interface and countdown tones. A persona supplies the instructor, movement clips and exercise posters. The reward catalog determines what that character can earn and equip.

**Preserve Default.** Keep `defaultPack` first, retain all existing sets and leave `public/instructor.glb`, `public/studio.webp` and `public/moves/` intact. All additions must work with the current exercise library, workout timer, Locker and offline app. Every launch and return from the background selects Default.

## 1. Plan the batch

Start with one row per requested set. Use the same row format to report what shipped.

| Display name | Theme ID and version | Persona ID and version | Model and clip overrides | Posters and studio | Tokens and tones | Reward catalog |
| --- | --- | --- | --- | --- | --- | --- |
| Requested label | Stable ID, positive integer | Shared ID and version, or Default | File and exercise IDs, or procedural | Files supplied or inherited | Values supplied or inherited | Slots, starter items, thresholds and visual targets |

- **New look, same motion.** Bind the new mesh to the original rig. Omit clips to reuse procedural animation, including grounded limb placement.
- **New motion, same look.** Export a compatible copy of the character with the changed actions embedded. Assign a separate persona ID if both motion sets should remain selectable.
- **New room or interface.** Reuse a persona across themes or omit `persona` to use the default instructor. Use the existing Locker for routine outfit and shoe color changes.
- **Different skeleton.** Retarget and bake every exercise to that skeleton. Include equivalent joint and contact tests for the new anatomy.

Only implement requested rows. The examples below illustrate the format. Each selectable set needs a visual definition and a reward catalog. Section 3 describes the shared Locker changes needed for the first batch. Keep exercise IDs, form cues, interval timings, progression, existing unlocks and saved data intact.

## 2. Package and register the sets

The app reads [src/packs/registry.ts](src/packs/registry.ts) at build time. Copying assets into a directory alone will not create a selectable set. The current loader accepts one self-contained skinned GLB per persona. External clip folders, runtime ZIP imports, videos, sprite sheets and Lottie files would need separate renderer support.

| Owner | Put files under | Fields that resolve here |
| --- | --- | --- |
| Persona | `public/packs/<personaId>/v<version>/` | `model` and each value in `posters` |
| Theme | `public/packs/<themeId>/v<version>/` | `studio` |

Use unique, stable theme IDs. Use lowercase ASCII letters, digits and hyphens. Reserve `default` for the base pack and avoid the theme ID `test` used by the local browser fixture. Theme and persona directories share a namespace, so give independent owners distinct IDs. Reuse the same persona definition for shared assets.

Use positive safe integers for versions. If an owner's files change, publish a new version directory and update the reference. Never silently replace the contents of an existing version. Give variants separate theme IDs to show them side by side.

Paths are relative to the owner's version directory. Use forward slashes and segments matching `^[\w-][\w.-]*$`. Exclude leading slashes, `public/` prefixes, external URLs, redirects, spaces, query strings and traversal segments. Match filename case exactly.

### Example with two themes and one instructor

The first choice inherits the default room. The second uses its own room and palette. Both use a single copy of the same animated instructor and all its posters.

```text
public/packs/
  coach-ash/v1/
    instructor.glb
    moves/
      reverse-lunge.webp
      squat.webp
      … one WebP per exercise ID
  studio-dusk/v2/
    room.webp
```

In `src/packs/registry.ts`, replace the existing single-entry `packs` declaration with the following example, substituting the requested sets. If other entries already exist, merge the additions into the same array. The file already imports `exercises` and defines `Persona`, `Pack` and `definePack`.

```ts
const ash: Persona = {
  personaId: 'coach-ash',
  version: 1,
  model: 'instructor.glb',
  posters: Object.fromEntries(exercises.map(({ id }) => [id, 'moves/' + id + '.webp'])),
}

export const packs: readonly Pack[] = [
  defaultPack,
  definePack({ themeId: 'ash-day', name: 'Ash · Day', version: 1, persona: ash }),
  definePack({
    themeId: 'studio-dusk',
    name: 'Ash · Dusk',
    version: 2,
    persona: ash,
    studio: 'room.webp',
    tokens: { accent: '#7dd3fc', panel: '#172033', easing: 'ease-out' },
    sound: { tickHz: 480, goHz: 820 },
  }),
]
```

- Required theme fields are `themeId`, `name` and `version`. A supplied persona requires `personaId` and `version`. A second registered entry automatically exposes the selector.
- Omitted fields inherit Default individually. For partial posters, supply an explicit map such as `{ squat: 'moves/squat.webp' }`. Unknown keys are ignored. If using the complete map above, deliver **every** mapped file, including posters for future exercises.
- A declared file that fails download or decoding causes the entire selection to fall back to Default. Validate all declarations before release. Invalid identifiers or paths can throw during registry initialization.
- Supported color tokens are `accent`, `ink`, `gray`, `line`, `panel` and `light`. Check contrast against the fixed dark shell and dark primary button text. Use a CSS timing function for `easing`. The two optional positive frequencies `tickHz` and `goHz` control synthesized cues. Preserve mute and reduced-motion behavior.

## 3. Give each set its own rewards

**Required work for the process adding sets.** The current Locker uses global `outfits` and `shoes` arrays in [src/progress.ts](src/progress.ts). Registering a theme alone still shows the original instructor's gear. Implement the catalog lookup, equipment storage and visual bindings below as part of the first batch. Then each additional set can supply its own catalog without changing the Locker component.

### Design rewards for the character

Choose rewards based on the displayed character and its story. The person using the app can select any available set. Never infer the user's gender or restrict access to a set based on it.

| Set concept | Example slots | Example unlocks | Visible result |
| --- | --- | --- | --- |
| Default female instructor | Training outfit, shoes | Cloud shoes at 20 XP, Lagoon tank at 50 XP | Existing shoe tint and fitted tank mesh |
| Tech character | Display, gadget | Terminal-green display, pixel glasses, circuit-board companion | Change the display material or reveal a rigged accessory |
| Monkey | Snack, collection | Banana, banana bunch, golden banana | Show a belt accessory or an earned collection badge |

Only offer a tank in a compatible female instructor's catalog. Tech and monkey sets get their own names, icons and visual effects. A banana can be a permanent collectible with no currency, spending or consumption mechanic. Keep hands, elbows and knees free for exercise contacts. A held prop must never obscure a cue or pass through the floor.

### Catalog contract

Create a catalog keyed by stable `themeId`. Each set must have an explicit entry, including Default. Themes sharing one persona may reference the same compatible catalog deliberately. Equipped choices remain independent per theme. The following TypeScript describes the **proposed extension** to implement. These fields are separate from the current `Theme` interface.

```ts
type RewardSlot = {
  id: string
  label: string
  starterId: string
  items: readonly {
    id: string
    name: string
    xp: number
    colors?: Record<string, string>     // GLB material name → CSS hex color
    showMaterials?: readonly string[]   // optional material layers, such as Tank
    showNodes?: readonly string[]       // exact GLB accessory node names
    badge?: string                     // built-in collection icon ID
  }[]
}

type RewardCatalogs = Readonly<Record<string, readonly RewardSlot[]>>
type EquippedByTheme = Record<string, Record<string, string>> // themeId → slotId → itemId

const snack: RewardSlot = {
  id: 'snack',
  label: 'Snack',
  starterId: 'none',
  items: [
    { id: 'none', name: 'No snack', xp: 0 },
    { id: 'banana', name: 'Banana', xp: 50, showNodes: ['BananaBelt'] },
    { id: 'golden-banana', name: 'Golden banana', xp: 150, showNodes: ['GoldBananaBelt'] },
  ],
}

// Example entry for a theme registered with themeId 'monkey-grove'.
const monkeyRewards: RewardCatalogs = { 'monkey-grove': [snack] }
```

Merge the requested entries into one catalog map. Resolve slots with `catalogs[pack.themeId]` and the selected item with `equippedByTheme[pack.themeId]?.[slot.id]`. For the two-theme example in section 2, both `ash-day` and `studio-dusk` need catalog entries even though the same model supplies their visuals.

Use stable slot IDs within each theme and stable item IDs within each slot. Each slot needs a zero-XP starter and one equipped choice. Use an explicit empty starter for optional accessories. Require nonnegative integer XP thresholds, unique IDs and real targets on the intended persona. Every unlock must produce a visible change or an accessible collectible. Keep slots from writing conflicting values to the same target. Reject broken catalogs in tests. If an optional binding is unavailable at runtime, hide the incompatible option and use the slot's safe starter. Never substitute another character's wardrobe.

### Progress, storage and rendering

1. **Keep one training history.** Use `stats(settings.history).xp` for all catalogs. An item unlocks when lifetime XP reaches its own threshold. At 50 XP, the example instructor can equip Lagoon and the example monkey can equip a banana. Switching sets neither awards XP nor spends it. Continue crediting completed work once through `finish`. Keep levels, goals, streaks and skip behavior unchanged.
2. **Preserve existing rewards.** Adapt the current `outfits` and `shoes` to the Default catalog with their existing IDs, colors, labels and thresholds. In [src/storage.ts](src/storage.ts), migrate the saved `prime50.v1` fields `outfit` and `shoes` into `equippedByTheme.default` if no mapped choice exists. Validate each choice against its catalog and earned XP on load and equip. Reset only a missing, invalid or locked choice to its starter. Preserve valid choices across asset versions. Never key ownership by version, display name or array index.
3. **Separate ownership from selection.** Save the per-theme equipment map locally. No current or last-used theme ID is restored. On launch or resume, show Default with its own gear. When the user explicitly reselects another set, restore that set's eligible gear. Do not fetch an inactive GLB merely to read its saved choices.
4. **Render the active catalog.** In [src/Pages.tsx](src/Pages.tsx), replace the fixed outfit and shoes loop with the committed theme's slots. Show readable names, required XP, locked, available and equipped states. Disable locked choices, expose selection to assistive technology and preview changes immediately. Replace the fixed gear lookup in [src/StudioView.tsx](src/StudioView.tsx) and fixed material assignments in [src/engine/live.ts](src/engine/live.ts) with the same resolved equipment in the library, Locker and player.
5. **Apply rewards atomically.** Stage the incoming model and its bindings before switching. Keep the old catalog until commit. On every set or equipment change, restore baseline colors, hide optional layers and apply only the active choices, even when paused or when two themes reuse the same GLB. Include accessories in the persona GLB. If external reward art is needed, extend `optionalAssets` and the staging loader to version, validate and release it with its pack. Keep inactive reward art out of the installation cache.

## 4. Build the instructor and motion

Use Node.js 24 and `npm ci` at the repository root. Run `npm run export:instructor` to obtain an editable `Prime50-instructor.glb` containing the original rig and all loops. See [VISUALS.md](VISUALS.md) for Blender import and export settings. Keep editable source files outside `public/`.

**Export contract**

- Export glTF 2.0 binary, uncompressed or Meshopt-compressed, with embedded buffers and textures, visible skinned geometry, joint weights, vertex colors and standard materials. The current loader has no Draco or KTX2 decoder.
- Work in metres with glTF +Y up, +Z forward and the mat centered at the origin. Its top is at `y = 0` and it measures 0.89 × 2.52 m. Preserve the pivot, scale, contact offsets and orientation. Keep the loop in place without accumulated root motion.
- For procedural fallback, preserve the 20 original bones, parenting, T-pose, identity rest rotations and segment lengths. The central chain is `Hips → Spine → Chest → Neck → Head → Ponytail`. Each side uses the exact prefix `Left` or `Right` on every limb bone. From `Chest` use `UpperArm → LowerArm → Hand`. From `Hips` use `UpperLeg → LowerLeg → Foot → Toes`. Retain the `Ponytail` bone even if the new mesh has no ponytail.
- Preserve `Top`, `Leggings`, `Shoes` and `Tank` for the Default wardrobe. Its optional Tank starts hidden. Other personas supply the exact materials and accessory nodes declared by their own catalogs. Use a single material slot per recolorable part and neutral textures for tinting. Test every wearable for clipping.
- An embedded clip with an exact exercise ID overrides that exercise's procedural pose **on the selected model**. Delete unchanged actions from the export if they should continue receiving procedural improvements. A missing clip needs a compatible rig. An unrelated skeleton must supply every clip.
- Export one positive-duration action per overridden ID. Bake the complete pose onto the deform bones. Unkeyed joints use their rest transforms. Include both sides of alternating moves and match first and last poses. The player samples normalized phase over `cycleSec` and controls pause and half speed. Remove unrelated and duplicate actions.
- [Motion validation](src/engine/motion.ts) checks for finite joint transforms and detectable bone movement at phases 0, 0.125, 0.25, 0.5 and 0.75. Even a hold needs subtle breathing motion. A frozen rig or an animation using only morph targets fails this check.

### Exercise acceptance table

Read [src/exercises.ts](src/exercises.ts) for the current list before each batch. Every registered exercise must play. Seconds describe a full loop. Phase is the normalized poster time. Height is the shared framing reference in metres.

| Exercise ID | Seconds | Phase | Camera | Height | Check throughout the loop |
| --- | ---: | ---: | --- | ---: | --- |
| `reverse-lunge` | 7.6 | 0.25 | `side` | 1.8 | Alternate legs, plant the front heel and lower the rear knee. |
| `squat` | 4 | 0.5 | `threeQuarter` | 1.8 | Keep heels planted, track knees over toes and reach forward. |
| `push-up` | 3.8 | 0.34 | `side` | 0.94 | Plant palms and toes, angle elbows back and move hips with shoulders. |
| `glute-bridge` | 4.4 | 0.5 | `side` | 0.78 | Ground feet and upper back. Stop at a straight shoulder–hip–knee line. |
| `plank` | 4.8 | 0.25 | `side` | 0.72 | Support on forearms and toes, elbows under shoulders. Keep hips level. |
| `jumping-jack` | 1.46 | 0.43 | `front` | 2.2 | Open and close during flight, coordinate arms and land softly on both feet. |
| `dead-bug` | 8 | 0.25 | `side` | 0.92 | Ground the pelvis and back while extending opposite limbs. Alternate sides. |
| `bird-dog` | 8 | 0.25 | `side` | 0.94 | Plant the supporting hand and knee. Alternate opposite reaches with level hips. |
| `calf-raise` | 3.6 | 0.5 | `threeQuarter` | 1.86 | Roll over the balls of both feet without pumping the knees. |
| `knee-push-up` | 3.8 | 0.3 | `threeQuarter` | 0.94 | Ground knees and palms. Keep head, hips and knees aligned. |
| `arm-circle` | 2.3 | 0.12 | `front` | 1.8 | Trace small steady circles with arms extended around shoulder height. |
| `hip-hinge` | 4 | 0.5 | `side` | 1.8 | Move hips back, maintain a long spine and finish with nearly vertical shins. |

## 5. Produce matching images

**Posters.** For a changed character, provide transparent sRGB WebP posters for all exercises. Match the existing 600 × 429 px output, camera and phase. Include the instructor, mat and shadow. Leave out the room and interface. The library, routine builder and still fallback use static posters, so choose a representative outfit.

**Protect the originals.** `node tools/capture.mjs` reads the default model and writes `public/moves/`. To use it for an alternative, work in a disposable copy of the checkout. Install dependencies there, put the candidate GLB at that copy's `public/instructor.glb`, and run `npm run dev -- --port 5173 --strictPort`. In a second terminal in that copy, run `node tools/capture.mjs` with Chromium and ImageMagick installed. Copy only the resulting WebPs into the real persona's versioned `moves/` directory. Repeat for each distinct character.

**Room.** Match the existing 1500 × 1000 px WebP. The background stretches to fit the studio, with a different crop for floor poses. Keep the center clear. The renderer adds the mat, instructor, lighting and shadows. Check both orientations and the full-screen view.

## 6. Preserve the runtime contract

Use the existing [pack session](src/packs/session.ts) and [asset loader](src/packs/assets.ts). All sets share one canvas, camera controls, timer and exercise registry.

| Event | Required result |
| --- | --- |
| Fresh launch, reload, offline restart or return from background | Default is active. No saved theme or persona is restored. |
| Navigation between app screens while visible | The active selection survives. Ordinary focus changes keep it. |
| Select another set | Keep the current set active until the new images, GLB and motions pass validation. Switch together, then release the old resources. |
| Rapid A → B → C selection | Only the latest request may commit. A late completion cannot replace C. |
| Page hidden, `pagehide` or back/forward cache restoration | Cancel pending work, restore Default and release temporary assets. A paused workout stays paused. |
| Unknown ID, broken asset, invalid motion or failed optional storage | Return to a usable Default. Preserve bookmarks, progress, timer settings and Locker selections. |

Keep optional files under `public/packs/`. The service worker precaches the shell and Default. The page stages optional assets on demand in versioned `prime50-pack-` caches, then releases obsolete buckets and blob URLs. Allow the incoming set to coexist temporarily with Default and the current set during validation. Never persist or sync the temporary selection. A fresh visit can require a new download even for a previously selected persona.

## 7. Verify and deliver the batch

Run the following from the real checkout after registration.

```sh
npm ci
npx playwright install --with-deps chromium --only-shell
npm run check
```

For each candidate preserving the original skeleton and proportions, also run `PRIME50_INSTRUCTOR=./path/to/candidate.glb npm test`. This exercises the original anatomical checks with that candidate. For a different rig, add equivalent tests against its own joints. Do not weaken existing Default checks.

[Framing tests](src/engine/poses.test.ts) sample eight phases per exercise. Across those samples the lowest vertex must lie strictly between −1 mm and +6 mm, and the highest below `frameHeight + 0.02` metres. The horizontal distance from the origin must stay below 1.4 m for floor exercises and 1.16 m for upright exercises. Inspect the intervals between samples for sliding or clipping.

- [ ] Verify every requested set is listed once. Resolve each registered path to a real file. Check that the default files and all earlier entries remain present.
- [ ] Check that catalog keys match registered theme IDs. Verify starter choices at zero XP and test one XP below and exactly at each positive threshold. Reject locked items. Test migration from an old save, removed items and paused previews.
- [ ] Equip different items in two themes sharing a persona. Verify that switching grants no XP. Background and restart, check Default's gear, then reselect each set and verify its own choices. Failed loads must leave no foreign gear visible.
- [ ] Review each loop at 1× and 0.5× from side, front and three-quarter views. Check contacts, loop seams, clothing, shadows, poster accuracy, camera rotation, pause and reduced motion.
- [ ] Exercise Default → A → B → Default, rapid switching, failed downloads, backgrounding mid-load, returning during a workout and an offline reload. Verify no optional downloads on installation. Inspect `data-theme` and `data-persona` on the document root when diagnosing selection.
- [ ] Check 440 × 956 and 956 × 440 CSS pixels. Ensure controls remain reachable and the canvas, posters and touch targets retain their bounds. The browser suite iterates registered sets. Geometry tests iterate distinct GLBs.
- [ ] Keep the core offline payload within 6 MiB, each deployed file within 25 MiB and the site within 20,000 files. The draw estimate allows 15 calls including two for the scene, two per ordinary material primitive and one per Tank primitive.
- [ ] Target 60 fps, pixel ratio capped at 2 and GPU memory at or below 120 MB on the target iPhone. Check peak memory during swaps. Record physical-device checks separately from Chromium emulation and flag unmeasured items.

Deliver the registry edit, versioned runtime files, reward catalogs, Locker integration, tests and completed inventory together. Report test results, asset sizes, known limitations and the location of editable sources. The existing [GitHub workflow](.github/workflows/prime50.yml) tests the build and deploys successful main-branch changes to Cloudflare Pages. No new backend, credentials or separate deployment path is needed.
