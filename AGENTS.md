# Motion Graphics Maker — Developer Guide

An open-source (MIT) local motion graphics app for university media production teams.
Runs locally on each editor's Mac (Express server + React preview + Headless Chrome CDP + `ffmpeg` export queue).

## Where things are

- `graphics/server.mjs`: the server and render queue. `graphics/lib/`: what it uses (renderer, Resolve, Premiere, decks, podcasts).
- `graphics/src/engine/`: animation primitives and the live player. `graphics/src/brand/`: Brand Profiles.
- `graphics/src/mgm/`: the graphics themselves, listed in `graphicTypes.mjs` and `registry.ts`, with shared helpers in `shared.tsx`.
- `graphics/ui/`: the editor. `desktop/`: the Mac app and its transcribing helper. `scripts/`: builds, releases and the leak check.

## Things that catch you out

### Rendering and export

- **Frame reuse** (`lib/frameReuse.mjs`): a frame whose DOM matches a recent one reuses its picture, so nothing a graphic draws may change without the DOM changing. Custom's canvas can't be seen, so its signature is null.
- **The bundled ffmpeg** can't decode H.264 or write raw frames. A video's still is taken in the browser (`stillOf`), and podcast captions are drawn as PNGs, decoded in Node and piped in.
- **Podcast videos** (`lib/podcast.mjs`) are never drawn frame by frame: Chrome draws each part once, then one ffmpeg run assembles them. Shorts and the quote reel are drawn whole. The parts in `podcast.tsx` are kept out of `GRAPHICS`, and `render-entry.tsx` looks them up too.
- **Clip cards** are the one graphic with sound. `clipPlan` says when the clip plays, and the preview, meter and export all read it. Levels are kept in the props, a letter a frame at 30 fps.

- **Review sheet** (`lib/reviewSheet.mjs`, `ui/ReviewSheet.tsx`): `stillsOf` picks its moments from what's on screen, so new types need nothing. A render backend needs `toPdf` as well as `openWorker`: Chrome's is in `renderer.mjs`, the Mac app's in `desktop/renderWorker.mjs`.
- **On-screen text** (`ui/screenText.ts`, `ui/OnScreenText.tsx`): anything that can't be read must become a gap, never be dropped. A chart's figures are only put with their labels when every one matches the data.
- **What's on screen** (`src/mgm/onScreen.ts`): words and times are read from the drawn page (`readingOf` in `ui/tooQuickCheck.ts`), so new types need nothing, except `data-words` on a chart's figures or a source and `data-says` on a number that counts. What needn't be read is left out by `tooQuick.ts`, not the reader.

### Resolve, Premiere and transcribing

- **Premiere** can't be scripted from outside: its panel asks the app (`/api/premiere/*`), and the app never calls Premiere. A test install with a `dev` file beside `main.js` takes `panel.js` from `http://127.0.0.1:3297`.
- **Transcribing** gives Resolve each clip's transcript, never over one it already has, and everything then reads Resolve's. Without the helper or macOS 26, Resolve transcribes.
- **Draft markers** (`ui/draftMarkers.ts`): everything about one is in its hidden data (`mgm-draft|…`). Only markers with that data may be moved or removed, and `resolveMarkers` leaves them out. Types in `ON_SCREEN` read `beatsOf`, so from the script window they get only a start and an end.

### Scripts, slides and sets

- A script and its graphics are a saved set (`lib/sets.mjs`). A graphic from one carries `fromScript`, and `App.tsx` writes it back as it changes: anything that makes it another graphic must drop `fromScript`.
- A set with `bare` has no script. Use `videosOf` on a set, not `readScript`.
- `timedAt` runs before the graphic is on screen, so it only uses `markerTargets` for types that don't read `beatsOf`.
- A cue the script only describes is a `request`: it opens as Custom, and `retime.ts` moves its `seconds` settings when the cut changes.
- **Placing slides** (`ui/slideMatch.ts`): `SURE` gets a time, `LIKELY` says Probably, the rest aren't placed. A wrong time that looks certain costs more than none, so try changes on real decks and transcripts before moving those. `put` holds the places the editor chose.
- **PDF decks** (`lib/pdfDeck.mjs`): go by where a line starts, not its height, which PDFKit gets wrong. Pages sharing a number in a row are one slide building up.
- **Chatbot answers** (`ui/notesPrompt.ts`) are never trusted: places come from the words given (`whereSaid`), quotations must be in the material, and unknown figures are flagged.
- **Files beside a script** (`lib/scriptFiles.mjs`): one folder down and by name only; `pathIn` refuses anything else. Offer near matches for the editor to choose from rather than guessing.
- Captions from a deck (`deckWords`) are only offered, never applied.
- In the script window, a cue's row keeps what's always used and anything that needs seeing to. Occasional actions go in its **⋯** menu.
- A new graphic type needs a place in `ROW_KINDS` (`ui/ownRow.ts`).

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
