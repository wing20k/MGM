# Motion Graphics Maker — User Guide

## Interface Overview

- **Top bar:** Access **Templates…**, **Save as template…**, **Team graphics…** (when a Team Folder is set), and **Recent decks…** on the left; **Undo/Redo**, **Clear**, **Show example**, the **Exports** drawer, the **Settings** cog (`⚙`), and **Quit** on the right.
- **Type bar:** Choose from 18 graphic types grouped by **Words**, **Data**, **Pictures**, and **Brand**.
- **Pinned Stage Card (top left):** Always visible — switch Brand Profile (when 2+ brands exist), pick your brand colour swatch, background style (**Subtle gradient**, **Solid colour**, or any configured custom background set), optional watermark toggle, duration, text size, font override, and layout/style/width options.
- **Form Tabs (`Content · Timing · Extras`):**
  - **Content:** Words, data, slides, images, and maps.
  - **Timing:** Entrance/exit animations, stagger, and beat timings (or drag beats directly on the timeline under the preview).
  - **Extras:** Add overlay shapes, arrows, hand-drawn circles, labels, spotlights, reveals, or extra pictures onto any graphic.
- **Preview & Timeline:** Live interactive player with **Checkerboard / Black / Video frame** backdrop, **Safe areas** (EBU R 95), and **Large preview** toggle. Click the preview or press `Space` to play/pause; `←` / `→` steps 1 frame (`Shift` + arrow steps 1 second). Below the preview sits a separate scrollable **Timeline** panel (click or drag the playhead whether playing or paused; fold it to give the preview more height).
- **Export bar:** Set file name, export folder, format (**ProRes** or **MP4**), frame rate (`24 / 25 / 30 / 50 fps`), and resolution (**4K** or **1080p**), or click **Save still** for a full-resolution PNG of the current frame.

## Export Formats & NLE Compatibility

| Format | Codec & Spec | Best For |
| --- | --- | --- |
| **ProRes (Overlay)** | Apple ProRes 4444 with alpha, Rec.709 (`.mov`) | Lower thirds, side panels, pop-up boxes, corner bugs, and any graphic over footage |
| **ProRes (Full screen)** | Apple ProRes 422 HQ, Rec.709 (`.mov`) | Full-screen slides, charts, quotes, timelines, and title cards |
| **MP4** | H.264 (`yuv420p`, Rec.709, faststart `.mp4`) | Quick client review, web uploads, LMS/VLE embeds (no alpha transparency) |
| **Save still** | Full-size PNG (transparent on overlays) | Static lower thirds, corner bugs, thumbnails, or reference frames |

Exports never overwrite existing files: each export increments `_v01`, `_v02`, `_v03` automatically.

## Text Graphic (Stack & Hollow)

The **Text** graphic supports framed shapes, clean words-only entrances, and word-by-word kinetic styles over footage or on a brand background.

- **Hollow mark (`*starred words*`):** Under **Colours and edge › Starred words**, choose **Hollow** (stored as `"outline"`, named **Hollow** so it isn't confused with the **Outline** text edge) to render starred words as outlined transparent letters. Over footage, edges and soft shadows are applied with `drop-shadow(...)` so hollow interiors stay clear. Works across standard Text styles, timed mark wipes, and word-by-word / a-few-at-a-time subtitles.
- **Stack style:** Under **Style › Words only**, choose **Stack** for tightly stacked heavy capitals (`weight 900`, `line-height 0.92`, `1.3×` scale) that reveal line-by-line through per-line masks — either **Rise up** (default), **Draw from left**, or **Draw from right** — with an adjustable **Time between lines** slider on the **Timing** tab and draggable per-line beats on the timeline. Choosing **Stack** automatically switches a default **Bold** mark to **Hollow** so starred words appear as outlined capitals. Because Stack relies on a heavy/Black font weight (`900`), the form checks the active font and warns if it lacks a `900` weight and falls back to Bold.

## Importing Decks (`.pptx`, `.key`, `.pdf`)

Drop a PowerPoint (`.pptx`), Keynote (`.key`), or PDF directly onto the app window:

- On **Slides**, **Carousel**, or **Pictures**: choose which slides (or embedded pictures) to import. PowerPoint animations/builds can import as timed Reveal extras.
- On **Side panel**: import bullet text from a slide.
- On **Chart** or **Table**: extract chart data series or table cells straight from a `.pptx`.
- On **Slide Rebuilder**: break a PowerPoint slide into individual text blocks, drawn shapes, and pictures so you can animate every element independently.

## Maps

In any picture slot (Slides, Carousel, Pictures, Side panel), click **Add map…** to open the built-in vector map editor (world, regions, or countries) with animated camera moves, pins, highlighted groups, and drawn routes.

## Custom Graphics

Choose **Custom** to describe an animation in plain English, copy the generated prompt into your preferred AI chatbot, and paste the returned JavaScript canvas code back in. Custom code runs inside a strictly sealed sandbox with no network or file access and includes an automatic flash/accessibility check.

## Optional DaVinci Resolve Studio Integration

If you edit in **DaVinci Resolve Studio** (macOS), the app auto-detects Resolve and offers:

- **Add to Resolve** / **On the timeline** / **Replace earlier versions** / **Markers on the clip** / **Slide the footage** directly on the Export bar.
- **Timings from Resolve…** and **From what's said…** (timing bullets, slides, or words to Resolve timeline markers or speech transcripts).
- **From Resolve** frame grab in the Preview backdrop bar.
- **Edit in Motion Graphics Maker** from Resolve's `Workspace › Scripts › Edit` menu.

If you edit in **Premiere Pro**, **Final Cut Pro**, or **Avid**, open **Settings › Integrations** and untick **DaVinci Resolve** to hide all Resolve controls cleanly.
