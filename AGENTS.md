# Motion Graphics Maker — Developer Guide

An open-source (MIT) local motion graphics app for university media production teams.
Runs locally on each editor's Mac (Express server + React preview + Headless Chrome CDP + `ffmpeg` export queue).

## Project Layout

- `graphics/server.mjs` — Express HTTP server, render queue, brand/template/shared stores, deck importers, optional Resolve bridge.
- `graphics/src/engine/` — MIT animation primitives (`index.tsx`: `useCurrentFrame`, `useVideoConfig`, `interpolate`, `Easing`, `delayRender`/`continueRender`, `AbsoluteFill`, `Img`) and live rAF `<Player>` (`Player.tsx`).
- `graphics/src/brand/` — Brand Profile schema, default neutral palette, WCAG luminance auto-contrast, active brand store, and `@font-face` + CSS variable injector.
- `graphics/src/mgm/` — All 19 graphic type components, shared helpers (`shared.tsx`), registry (`registry.ts`, `graphicTypes.mjs`), layouts, beats, extras, maps, and sandboxed Custom runner.
- `graphics/src/render-entry.tsx` + `graphics/ui/render.html` + `graphics/ui/render.tsx` — Headless Chrome render harness used by `lib/renderer.mjs`.
- `graphics/lib/renderer.mjs` — Pure-Node CDP client (Node 22 native WebSocket) spawning parallel headless Chrome workers and piping ordered PNG frames into `ffmpeg` (ProRes 4444, ProRes 422 HQ, H.264 MP4, PNG stills).
- `graphics/lib/frameReuse.mjs` — Faster exports: the render page gives each frame a signature of its DOM (`render-entry.tsx`; null for anything it can't see, such as Custom's canvas), and a frame with a recent one's signature uses its picture. So nothing a graphic draws may change without the DOM changing.
- `graphics/lib/premiere.mjs` + `graphics/premiere/` — Premiere Pro: the queue its panel checks in to (`/api/premiere/*`), and the UXP panel itself (installed with Adobe's installer from Settings; runs in the background, imports and places exports). Premiere can't be scripted from outside, so the panel asks and the app never calls Premiere. A test install with a `dev` file beside `main.js` takes `panel.js` from `http://127.0.0.1:3297`.
- `desktop/transcribe/main.swift` + `graphics/lib/transcribe.mjs` + `graphics/ui/Transcribe.tsx` — Transcribing on this Mac: a small Swift helper (macOS 26's speech model; `desktop/bin/transcribe`) prints a file's words with their times, the server queues clips one at a time, and Resolve is given each clip's transcript (`resolveSetTranscript`), never over one it has. Everything then reads Resolve's transcripts (`resolveTranscript`). Without the helper or macOS 26, Resolve transcribes.
- `graphics/ui/ScriptWindow.tsx` + `script.ts`, `scriptAlign.ts`, `scriptGraphics.ts` + `graphics/lib/docx.mjs` — Graphics from a script: `script.ts` finds a script's videos and cues, `scriptAlign.ts` lines its words up with the timeline's transcript (retakes, half-finished cuts), `scriptGraphics.ts` says what each cue could be and times it (`timedAt`). A script and its graphics are a saved set (`lib/sets.mjs`, `data/sets/<id>.json`): `scriptSet.ts` has the plain functions (each graphic's state, `signature` for "changed since its export", moving with the cut), `useScriptSet.ts` keeps the open one saved. A graphic from a script carries `fromScript` (set, cue, kind) and `App.tsx` writes it back to its set as it changes; anything that makes it another graphic must drop that. In the window, a cue's row keeps what's always used and anything that needs seeing to; occasional actions go in its **⋯** menu (`PopMenu.tsx`), not on the row. A graphic the script only describes is a `request` cue: it opens as Custom, and `heard.ts` puts its paragraph and what's said when in the prompt (`heard` in its props); `retime.ts` moves its code's `seconds` settings with the words when the cut changes, as `codeSettings`. `timedAt` runs before the graphic is on screen, so it only uses `markerTargets` for types that don't read `beatsOf`.
- `graphics/lib/scriptFiles.mjs` + `graphics/ui/scriptFiles.ts` — The pictures and clips beside a script: the server lists its folder (one folder down, by name only: `pathIn` refuses anything else) and copies in the ones used; `filesFor` matches them to cues by number, then name, and gives `like` for the editor to choose from rather than guess. A set keeps `folder`, `files` and `chosen`. Option keys include the files' names, so another picture is another graphic.
- `graphics/src/mgm/clipCard.tsx` + `clipPlan.mjs` + `graphics/ui/clips.ts` + `forms/ClipForm.tsx` — Clip cards, the one graphic with sound. `clipPlan` says when its clip plays (preview, meter and export all read it); its levels are kept in its props, a letter a frame at 30 fps. `renderVideo({ sound })` adds it to the export (AAC in an MP4, 32-bit float PCM in ProRes: what the bundled ffmpeg can write). In Resolve, `putSound` (`lib/resolve.mjs`) puts it on a free stereo track from A2, linked, and it's moved, fitted and replaced with its picture. The bundled ffmpeg can't decode H.264, so a video's still is taken in the browser (`stillOf`).
- `graphics/ui/deckWords.ts` + `forms/CaptionField.tsx` — Captions from the deck: a picture's alt text and its slide's notes, kept on the graphic as `deckWords` (by picture URL) and only offered. `ui/beside.ts` puts a script's words beside a slide's picture, as Slide Rebuilder pieces.
- `graphics/lib/brandStore.mjs` — Local & Team Folder Brand Profile CRUD and `.mgmbrand.zip` export/import.
- `graphics/lib/podcast.mjs` + `graphics/src/mgm/podcastPlan.mjs`, `srt.mjs`, `meter.mjs`, `podcast.tsx` + `graphics/ui/Podcast.tsx` — Podcast videos: an episode's audio and SRT transcript made into a long branded MP4. Never drawn frame by frame: Chrome draws the parts once (background loop, intro, each card as a ProRes 4444 clip, end card; kept in `podcast-cache`), then one ffmpeg run loops the background, lays the parts over it and adds the audio and the meter (painted in Node from per-frame levels). The `.srt`, YouTube chapters and a thumbnail go beside the video. Shorts (`podcastShort.mjs`) are 15–90 s vertical clips (1080 × 1920, the renderer's `width`/`height`) drawn whole in Chrome with the words burned in, then given their stretch of the audio. Captions on the long video (`podcastCaptions.mjs`) are drawn once each by Chrome as PNGs (`renderVideo` format `frames`), decoded in Node (`lib/png.mjs`) and fed to ffmpeg on pipe 3 at 10 fps: the bundled ffmpeg can't decode H.264 or write raw frames. The quote reel (`podcastReel.mjs`) is the quotes alone, large, then the end card, silent and looping, drawn whole in Chrome. The parts in `podcast.tsx` are kept out of `GRAPHICS` (render-entry looks them up too); the cards are the ordinary Quote, Lower third and Text graphics. `npm run check:podcast` makes one from start to finish.
- `graphics/lib/platform/mac.mjs` — Isolated macOS OS helpers (folder picker, reveal in Finder, app window launch).
- `graphics/ui/` — Editor UI (`App.tsx`, `SettingsModal.tsx`, `ContentForm.tsx`, `Preview.tsx`, `Exports.tsx`, `Header.tsx`, etc.).
- `install/install.command` — macOS installer creating `~/Applications/Motion Graphics Maker`.
- `scripts/release.mjs` — Builds prebuilt `dist/`, runs checks, creates release tarball + `latest.json`.
- `scripts/leak-check.mjs` — Verifies no institutional or private strings are committed.

## Development & Checks

- **Run dev server:** `npm start` (opens `http://127.0.0.1:3211`; use `PORT=3298 NO_OPEN=1 MGM_DATA_DIR=/tmp/mgm-dev` when testing alongside another copy).
- **Run production bundle locally:** `cd graphics && npm run build && MGM_USE_DIST=1 PORT=3298 NO_OPEN=1 npm run dev`
- **Type check:** `cd graphics && npx tsc --noEmit -p .`
- **Unit tests:** `npm test` (runs `graphics/test/*.test.ts` and `.mjs` via esbuild + Node test runner)
- **Visual regression check:** `npm run check` (renders fixtures via Headless Chrome and compares before/after in `output/check/report.html`)
- **Frame reuse check:** `npm run check:reuse` (every frame of a spread of fixtures: those with one signature must be the same picture; `-- --all` for all of them; run `npm run check` first for its pictures)
- **Podcast video check:** `npm run check:podcast` (a made-up episode through the real renderer and ffmpeg: codecs, length, files beside it, `_v02`, seamless loop)
- **Transcribe helper:** `npm run build:transcribe` (needs Xcode 26 or its command line tools; `dist:mac` runs it, and the dev copy uses Resolve's transcribing without it)
- **Bundled ffmpeg:** `npm run build:ffmpeg` (LGPL only: no `--enable-gpl`, so no libx264 or drawtext). Podcast videos need its audio decoders, AAC, `overlay` and the `f32le` muxer; `ffmpegCanAssemble()` says what's missing.
- **Leak check:** `npm run leak-check`

## Design Rules

- **100% MIT dependencies:** Never add GPL or proprietary/source-available rendering libraries.
- **Deterministic frame rendering:** All animations are pure functions of `useCurrentFrame()` and `interpolate()` using the shared easing curves in `src/mgm/shared.tsx`. No CSS transitions/animations in templates.
- **Brand-driven styling:** Templates must read colours via `colourById`, `inkOf`, `inkA`, `edgeOf`, `accentOf`, and `BrandFill`, and fonts via `FONT_SANS`/`FONT_SERIF` (or `fontSans()`/`fontSerif()` for canvas). Never hardcode institution colours, logos, or proprietary fonts.
- **Never overwrite exports:** Always increment `_v01`, `_v02`… via `lib/versions.mjs`. Removing an entry from the Exports list never deletes the video file.
- **Custom code sandbox:** Keep `customSandbox.ts` sealed (`sandbox="allow-scripts"` without `allow-same-origin`, strict CSP, no network/DOM/filesystem access).
- **Optional integrations:** DaVinci Resolve and Team Folder features must degrade cleanly and hide their UI when disabled or unconfigured.
- **Backwards compatibility:** New graphic props must be optional with safe defaults and handled in `upgradeProps` (`src/mgm/registry.ts`).
