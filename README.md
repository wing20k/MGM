# Motion Graphics Maker

A free, open-source (MIT) local desktop web app for university media production teams and video editors to create consistent, on-brand motion graphics quickly and export broadcast-ready video files for any non-linear editor (DaVinci Resolve, Adobe Premiere Pro, Final Cut Pro, or Avid Media Composer).

Runs completely locally on your Mac with zero cloud accounts, zero subscription fees, and a pure MIT Headless Chrome + `ffmpeg` rendering engine.

## Features

- **19 ready-to-use graphic types** for teaching, research, and institutional video — from lower thirds and side panels to animated charts, timelines, maps, Slide Rebuilder, and sandboxed AI-assisted Custom graphics.
- **Multi-Brand Profiles** (`Settings › Brands`) — configure your institution's colours (with automatic WCAG contrast ink), typography (bundled open-source **Source Sans 3** + **Source Serif 4**, or upload your own `.woff2` / `.ttf` / `.otf` fonts), generated Gradient/Solid or custom backgrounds, optional corner watermark, and auto-measured logos. Share your brand with colleagues as a single `.mgmbrand.zip` **Brand Pack**.
- **Broadcast & web exports** — ProRes 4444 (with alpha transparency for overlays), ProRes 422 HQ (full-screen graphics), H.264 MP4 (small review/web files), and full-resolution PNG stills, all in 4K or 1080p, Rec.709 tagged, and versioned safely (`_v01`, `_v02`… — never overwriting files). One click exports from under the preview; an Export window holds every setting, Resolve and Premiere options, and the export queue and history.
- **Works with any NLE** — ProRes `.mov`, H.264 `.mp4`, and PNG stills drop straight into Premiere Pro, Final Cut Pro, Avid, or DaVinci Resolve. Optional **DaVinci Resolve Studio** integration (toggle on/off in `Settings › Integrations`) adds one-click media pool import, timeline placement, footage sliding, marker/transcript timing, and round-trip editing. Optional **Adobe Premiere Pro** integration (Premiere Pro 2026 or later, through a small panel installed from Settings) adds exports to the open project and sequence by themselves, and times graphics from the sequence's markers.
- **Optional Team Folder** — point Settings to any synced folder (SharePoint/OneDrive, Google Drive, Dropbox, or SMB/NAS) to share Brand Profiles, Team Templates, and Team Graphics across your team. Leave unset for clean solo mode.
- **Podcast videos** — turn an episode's audio and SRT transcript into a branded 1080p YouTube video with pull quotes, guest and chapter cards, captions or an audio meter, and an end card with a QR code (plus the `.srt`, chapters and a thumbnail beside it); vertical shorts with the words burned in; and a silent, looping quote reel for screens. Quotes and chapters can be suggested by your own chatbot.
- **PowerPoint, Keynote & PDF imports** — drop a `.pptx`, `.key`, or `.pdf` straight onto the window to import slides, extract charts/tables, or rebuild static slides into animated scenes.

## Graphic Types

| Group | Graphic | What it makes |
| --- | --- | --- |
| **Words** | **Side panel** | Animated bullets or swapping pictures on a left/right panel — or floating directly over footage with no bar (ProRes 4444) |
| | **Pop-up box** | Centred or placed callout box with timed lines over footage (ProRes 4444) |
| | **Lower third** | Speaker name and two lines in 5 styles (*Accent bar*, *Two-tone*, *Modern card*, *Editorial line*, *Solid block*), left or right aligned, with automatic fit checking (ProRes 4444) |
| | **Quote** | Full-screen, side-panel, or floating box quote with attribution |
| | **Text** | Typographic titles, kinetic word reveals, labels, and closing cards |
| | **Callout** | Arrows, boxes, spotlights, labels, and hand-drawn annotations over footage |
| **Data** | **Stats** | Up to three animated figures with rings, tiles, or column visuals |
| | **Chart** | Bar, line, pie/doughnut, and range charts (single or multi-series; `.pptx` import) |
| | **Table** | Clean animated data tables with row/column highlights (`.pptx` import) |
| | **Timeline** | Point-by-point chronological timelines or multi-band **Era timelines** |
| | **Flowchart** | Step-by-step process diagrams with moving highlights |
| **Pictures** | **Slides** | Multi-slide sequences with cropping, slow zoom, pinned annotations, and remade bullet slides |
| | **Carousel** | Animated row/deck of images or maps with captions and holds |
| | **Pictures** | Multi-image layouts (1–6 pictures or maps) revealing together or in turn |
| | **Slide Rebuilder** | Break a `.pptx` slide into independent shapes, text, and images with custom entrances |
| | **Clip card** | A title, picture and moving sound meter to look at while an audio or video clip plays, with its sound in the export |
| | **Custom** | Sandboxed HTML5 Canvas animations generated with your own AI chatbot prompt |

Every graphic also supports **Extras** (overlay shapes, arrows, hand-drawn circles, labels, and pictures) and **Maps** (built-in Natural Earth vector atlas with custom pins and animated routes inside any picture slot).

## Requirements

- **macOS (Apple Silicon)** — the packaged `.dmg` bundles Electron's Chromium, Node.js, and a pure-LGPL `ffmpeg` build, so **no Terminal, Homebrew, Chrome, or Node install is needed**.
- **Running from source (dev):** macOS, Node.js 22+, Google Chrome (or Chromium), and `ffmpeg`.

## Installing the Mac App (`.dmg`)

1. Download the latest `Motion Graphics Maker-<version>-arm64.dmg` from GitHub Releases.
2. Open the `.dmg` and drag **Motion Graphics Maker** into your **Applications** folder.
3. Double-click it to launch (no Terminal window). Because this is an unsigned open-source app, macOS will ask you to approve it once in **System Settings › Privacy & Security › Open Anyway**.

**Moving from version 3:** the app uses the same data folder (`~/Library/Application Support/Motion Graphics Maker`), so your exports list, settings and draft carry over. The first time it opens, it copies that folder beside itself as `Motion Graphics Maker backup <date>`, so going back to version 3 is a matter of putting the copy back. Once you're happy, **Settings › Updates** moves version 3 to the Trash. Resolve's **Edit in Motion Graphics Maker** script is rewritten to open the new app each time it starts.

The app can quietly check GitHub Releases for updates (configurable in **Settings › Updates**) and always lets you choose whether to download or skip an update.

## Quick Start (from source)

```bash
git clone <repository-url> motion-graphics-maker
cd motion-graphics-maker
npm run setup
npm start
```

The dev server opens at `http://127.0.0.1:3211`.

### Building the macOS `.dmg` locally

```bash
npm run dist:mac
```

This runs TypeScript checks, unit tests, leak checks, builds `graphics/dist/`, compiles a self-contained pure-LGPL Apple Silicon `ffmpeg` + `ffprobe` from official FFmpeg source (cached in `desktop/bin/`), and outputs `output/release/Motion Graphics Maker-<version>-arm64.dmg`.

## Documentation

- [User Guide](docs/guide.md) — every graphic type, timing, exporting, and importing decks
- [Brand Setup & Team Sharing](docs/brand-setup.md) — configuring university Brand Profiles, `.mgmbrand.zip` Brand Packs, and Team Folders
- [Changelog](CHANGELOG.md) — release notes

## Licence

MIT — see [LICENSE](LICENSE).
