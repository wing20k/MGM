# Changelog

## 4.5.0

### Added
- **Export as new** and **Replace “name”**: once a graphic has been exported, the Export bar and the Export window have a button for each, so it's plain whether the next export replaces the last one in Resolve or is a graphic of its own
- **Time from what's said…** has its own button beside **Timings from Resolve…**. It needs no markers, and offers to have Resolve transcribe the clip if it hasn't been

### Changed
- **The last marker is where the graphic ends**, with its out animation finished by then. Before, the out animation started there and the graphic ran on past the marker. The dialog says if the marker is too soon after the last thing to come in. Graphics already timed keep their lengths
- **Loading a new slide starts a new graphic.** After an export, another slide's words, a chart, a table or a slide to rebuild no longer replaces the last graphic on the timeline or goes to its place. **Replace “name” instead** goes back
- The Export window's **Export and close** is now a tick box, **Close after exporting**, which it remembers
- **A newly loaded slide starts with default timings** and length, rather than keeping the last one's. The look, and the gap between bullets, stay
- **What's said finds bullets better**: one written "Term – what it means" is found where the term is said
- **Exports are faster**: frames where nothing has changed aren't captured again. Custom graphics are still captured frame by frame

### Fixed
- **What's said on the Slide Rebuilder** now listens for the words each step brings in. It was looking for the pieces' names, so nothing was found

## 4.4.0

### Added
- **The Export window**, as Resolve's Deliver page and Premiere's Export mode: **Export settings…** (beside Export) or **Exports** in the heading opens it. It has a still of the graphic fully in, the output settings with the file name it will have, DaVinci Resolve and Premiere Pro with each option written out under it (no more reading tooltips), and the exports list. **Export and close** exports and closes it

### Changed
- **The Export bar** under the preview is slimmer: the file name, a line saying where the export goes and how (folder, format, size, frame rate, Resolve or Premiere), **Export settings…**, **Save still** and **Export**, which uses the settings as they are. An amber **Markers, this export only** shows while Markers on the clip is on. The preview gets the room the old bar took
- **The exports list** is in the Export window, rather than a column beside the preview

## 4.3.0

### Added
- **Podcast videos**: **Podcast** in the header makes an episode's audio and SRT transcript into a branded 1080p video for YouTube. It has pull quotes when they're said, a guest card, chapter cards, a moving background that loops without a seam, an intro over the opening and an end card with a QR code. The captions (`.srt`), YouTube chapters and a thumbnail go beside it. A 30-minute episode takes a few minutes, and exporting again only draws what changed
- **Picking quotes**: drag across words in the transcript to add a quote, guest card or chapter, or use **+ card** beside a name someone says. Opening a card shows it in the preview
- **Suggest with a chatbot**: your own chatbot suggests quotes, chapters and guest cards from the transcript, to tick and add. Nothing is sent from the app. Quotes not said word for word are left out, with a note to paste back
- **Along the bottom**: an audio meter, captions of what's said, both, or nothing
- **Background motion**: Soft light, Floating shapes, Drawing lines, Waves, Dot ripple or Still
- **Shorts**: vertical videos (1080 × 1920, 15 to 90 seconds) of a stretch of the episode, with the words burned in, for YouTube Shorts, Reels and TikTok
- **The quote reel**: the quotes alone, large, then the end card, with no sound and looping without a seam, for screens around the building
- **Export** for an episode: its own folder, a tick for the video, each short and the reel (with **All**, **None** and **Only**), and each export's progress in the workspace

## 4.2.0

### Added
- **Slide Rebuilder: one line at a time.** Words that look like a list but are one text box in PowerPoint can come in (or go, or be emphasised) a line at a time: tick **One line at a time** on the step. The words stay where they are, and each line has its own time on the timeline and takes its own Resolve marker
- **Slide Rebuilder: Split into lines** in Edit layout makes a piece of each line, where it sits and at the same size, for lines that each do something different
- **The Content, Timing and Extras tabs** stand out more: folder tabs on a darker strip, with bigger labels and the open one joined to its page

### Fixed
- **Text**: long questions, key terms and answers wrap across the width there is, at the size they're drawn, instead of sitting in a narrow column in the middle. A smaller **Text size** makes the lines longer
- **Text**: boxes and corners fit their words exactly, measured in the brand font once it's loaded rather than in a stand-in

## 4.1.1

### Fixed
- **Timings from Resolve** on a single slide or image: with just a start and an end marker, **Use markers** was greyed out. Now it starts the graphic at the first and sets its length from the last

## 4.1.0

### Added
- **Adobe Premiere Pro** in Settings › Integrations, beside DaVinci Resolve: each editor's options show only when it's ticked
- **Add to Premiere** in the Export bar: the export goes into a Motion Graphics Maker bin in the open project and, with **On the sequence**, onto the open sequence at its start marker or the playhead, on a free track, scaled to the sequence's size. Through a small panel installed from Settings (Premiere Pro 2026 or later), which works in the background while Premiere is open
- **Timings from Premiere…** under Timing: the open sequence's markers through the panel, colours and all, as Timings from Resolve does, and it offers to remove them afterwards; or a markers file (File › Export › Markers) with nothing installed
- **The Premiere panel** says in Settings whether it's connected and up to date (the Export bar says when it's out of date after an update); **Remove the Premiere panel** takes it out again
- **More frame rates**: 23.976, 29.97, 59.94 and 60 fps beside 24, 25, 30 and 50, in the Export bar and Settings; the fractional ones are written as the exact rates, so editors don't retime them
- **Size and Frame rate follow the editor**: with Add to Resolve or Add to Premiere ticked, they match the open timeline or sequence
- **Support the project** in About, linking to Ko-fi

### Fixed
- **Stats** stacked one above another no longer shift sideways as their figures count up: each figure keeps the room of its final value from the start

## 4.0.0

### Added
- **Text** *Stack* style (tightly stacked heavy capitals with staggered per-line masked rises and automatic heavy-weight font check) and *Hollow* mark for starred words (transparent outlined letters with drop-shadow edge support over footage)
- Five **Lower third** styles (*Accent bar*, *Two-tone* with matched-width plates, *Modern card*, *Editorial line*, and classic *Solid block*) plus Left/Right alignment
- **Side panel** *No panel (over footage)* mode for floating bullets directly over video with configurable text edge/shadow
- Fresh neutral default studio colour palette (**Midnight, Ocean, Emerald, Terracotta, Ochre, Indigo, Berry, Graphite, Sand, Black, White**)
- Fixed-size **Settings** modal with left-sidebar navigation (**Brands**, **Export**, **Team Folder**, **Integrations**) and a clean **DaVinci Resolve** integration checkbox

- The brand's **logo as a picture**: **Logo** in Extras on any graphic and **Add the logo** in the Slide Rebuilder, cut to its drawn edges and in the version for the graphic's colour (or fixed to the light or dark one)

- **Moving from version 3**: the first start copies version 3's data folder beside itself (`Motion Graphics Maker backup <date>`) before using it, so a Mac can go back
- The desktop app writes Resolve's **Motion Graphics Maker** and **Edit in Motion Graphics Maker** scripts each time it opens, in Scripts/Utility where version 3 put them, pointing at itself, so they open this app after a move or an update (not when Resolve is off in Settings, or when the app is running from its disk image or a build folder)
- **Settings › Updates** offers to move version 3 to the Trash once you're happy with this one (never automatically, and not while it's open)
- **Align** for words in Extras (words, labels, and a box's or circle's words): left, centre or right
- Extras snap to each other's edges and middles as well as the safe areas
- **Slides**: caption size and alignment for all of a graphic's captions, on the Stage card
- Every slider has **−** / **+** for one step (hold to repeat), and its value can be clicked and typed
- **Edit in Slide Rebuilder** on Slides takes a deck's slides apart into their words, shapes and pictures, as the Slide Rebuilder's deck import does, instead of copying each slide as one picture
- **Settings › About**, also from the app menu: version, licence, help and credits
- A new app icon
- **Share with team** on a brand in Settings › Brands copies it to the Team Folder (and **Update team copy** passes changes on), in place of importing its pack again

### Removed
- The **Logo** graphic and its corner bug: an end card is a Slide Rebuilder layout with the logo, and a bug is best added in the editor. Brands keep a primary and secondary logo (each for light and dark backgrounds); the monochrome and corner bug slots are gone

### Improved
- Moved **Settings** to a right-side cog (`⚙`) icon so **Recent decks…** stays in its original position
- Always-visible **Width** slider on the **Side panel** and **Lower third** Stage cards
- Separated **Preview** and fixed-height scrollable **Timeline** panels so adding tracks never resizes the preview
- Click-to-play/pause on the preview canvas and live timeline scrubbing during playback
- Faster exports via parallel Chrome worker startup, per-worker preparation, and single-tick settled frame capture

### Fixed
- **Text** graphic width measurement and right-edge clipping caused by passing CSS `var(...)` fonts to Canvas 2D (also fixed in Extras, Maps, and Slide Rebuilder copy)
- Exports now lay out exactly as the preview does: boxes with padding (Lower third, Text, Stats, Extras and others) came out wider than the preview, as the export page measured widths without their padding
- **Text**'s *Stack* lines ease out on the way off, as they ease in
- **Callout** *Fit box to text*, pinned extras, and *Move and size* selectors updated from legacy `.__remotion-player` to `.mgm-player`
- **Callout** label reveals (*Rises in*, *Opens from a line*, *Draws on*) across all five label styles, plus `transformOrigin` for plain Extras
- Dev-mode export harness path (`/render.html` → `./render.tsx`) so exports work cleanly under Vite dev server as well as production builds
- DaVinci Resolve **Slide the footage** Fusion composition retry loop (`bmd.wait`) so newly copied timeline clips settle before `AddFusionComp()` is called

## 0.1.0

Initial public open-source (MIT) release of Motion Graphics Maker:

- Pure MIT rendering engine using local Headless Chrome (CDP) and `ffmpeg` (ProRes 4444 with alpha, ProRes 422 HQ, H.264 MP4, and PNG stills, Rec.709 tagged)
- Multi-Brand Profile manager in Settings with custom colours (auto WCAG contrast ink), bundled Source Sans 3 & Source Serif 4 fonts plus custom font uploads, Gradient/Solid/Custom backgrounds, optional corner watermark, auto-measured logo slots, and `.mgmbrand.zip` Brand Pack import/export
- All 18 graphic types including Maps, Slide Rebuilder, Extras, and sandboxed Custom code graphics
- Pinned Stage Card and 3-tab form layout (`Content · Timing · Extras`) with keyboard preview controls
- Optional Team Folder sharing (SharePoint/OneDrive, Google Drive, Dropbox, or SMB/NAS) and optional DaVinci Resolve Studio integration
- Prebuilt macOS installer and GitHub Releases / Team Folder update support
