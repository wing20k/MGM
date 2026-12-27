# Changelog

## Unreleased

### Added
- **Script…** has **Full screen: the slide's picture, a line at a time**. Each line or point on the slide is covered until it's said, and its times can go to Resolve as markers and be read back. A slide whose lines can't be told apart comes in whole, and the app says so

### Changed
- Graphics opened from **Script…** go at better times to start from. One that isn't read out stays until its words can be read, then goes at the end of a sentence. That covers slides, side panels and pop-up boxes, which could go after a few seconds however much was on them, and gives a last bullet time to be read
- A graphic whose words are read out goes half a second after the last one, not a second and a half. **Stays after it's been read** in **Time from what's said…** starts at half a second too
- **Full screen: the slide's picture** knows the slide's words, so it stays while they're read out or talked about. It always went after 8 seconds

### Fixed
- One bullet that seemed to be said minutes later could keep a slide up until then

## 4.8.0

### Added
- **On-screen text…**, in the **Timeline check**, makes a text file of what the graphics say and when, to go beside the finished video for students who can't see them. It asks about each picture, Custom graphic or anything else it can't read, offering the slide's words or the deck's alt text where there are some. Anything left empty is marked in the file
- **Review sheet…**, in **Script…** and in the **Timeline check**, makes a PDF to send to whoever checks the names, spellings and facts: each graphic's picture, its time in the video, its words as text, and room for corrections. Slides, carousels and quotes in turn get a picture each. It goes in your export folder, and never replaces an earlier one
- **Too quick to read:** a line under the preview says when words aren't up long enough, such as a last bullet that comes in just before the graphic goes, and about how much longer they need. In **Script…**, the graphic's row says so too. It only warns, and leaves out words that are being read aloud
- **PDF slides in Script…**, with a script or without. Pages are placed by what's said, as a PowerPoint's slides are. One with a picture and bullets starts as **Full screen: picture and bullets**: the picture cropped from the page, the bullets coming in as they're said. One with only words can be a side panel or full screen. Pages that build up one slide become one graphic
- **Crop** for the pictures beside a slide remade from its words
- **Start and end a graphic on a word.** In **Time from what's said…**, click **Starts** or **Ends**, then a word in the transcript. The graphic comes in on the first and starts to go once the last has been said, with no markers needed. Pictures, carousels and callouts can now be put on words there too
- **Type to find a word** in that transcript, anywhere on the timeline, for **Look from another word…** or anything else you're choosing
- **Clear all**, beside **Clear**, empties every graphic in one click before you start on another video. **Undo** brings them back

### Changed
- **Clear all** in **Script…** replaces **Another script…** and **Start another…**. It empties the window for the next video and takes the script's graphics out of the main window. The script is still kept under **Ones you've worked on**
- **Suggest…** says what's in the prompt before you copy it, and can show all of it. Your own notes are now clearly an optional extra
- A script with no cues says why its list is empty, and points to **Suggest…** and **Add a graphic…**

### Fixed
- The tick on a row in **Script…** changes with one click. It took two if the row wasn't the chosen one
- A slide the app had put at **Probably 4:10** no longer says so once you've timed its graphic or exported it: it has the time you gave it
- **Script…** starts with the background you last picked, or your brand's default. It used to take whatever the graphic on screen had, so it could come up as **Subtle gradient**

## 4.7.0

### Added
- **No script needed.** In **Script…**, choose or drop in a deck, pictures or clips, and each slide and file gets a row to open, join and export, as a script's graphics do. Slides are placed on the timeline by what's said: a time where the app is confident, **Probably 4:10** where it's worth checking, and **Not placed** where there's too little to go on, as with most slides that are only a picture
- **Put it at the playhead** and **Find it in what's said…** place the rest, or move one. At the playhead, it starts on that exact frame. If the cut changes, it stays with the words it was put at
- **Put its markers in Resolve** shows a graphic's timing on the timeline: markers for its start, each thing that comes in and its end, to drag there and read back. It's in **Timings from Resolve…**, and in **Script…** for one graphic or all of them at once. Your own markers are left alone
- **Only have notes?** and **Suggest…**, in **Script…**, turn an email or notes, what's said and the deck into a list of graphics with your own chatbot. Each is placed where its words are said, quotes have to be word for word, and figures that aren't in what it was given are pointed out
- **Add a graphic…** puts one of your own on any list in **Script…**, at the playhead, and **Start an empty list** begins one with nothing in it

### Fixed
- **Slide Rebuilder:** words in a text box over a slide's card keep the deck's colour, so they no longer come in white on a white card. A slide you'd already opened from a script keeps its white words until you choose **Start again…** in its **⋯** menu

## 4.6.0

### Added
- **Script…** reads a lecture's script (Word, or pasted) and its deck, and lists the graphics each video asks for: slides, quotations, words and lists. Once some of it is on Resolve's timeline, each has the time its words are said, even in a rough cut with retakes. **Open** makes the graphic, filled in, with its lines timed and its place on the timeline set
- **A script's graphics are saved as you work.** Open one, change it, go back to the list and open the next: each keeps its changes, timings and place, and the list says which are ready, exported or changed since. **Export all ready** sends the ones you've been through to the export queue together. Scripts you've worked on are kept, to go back to
- **Time from what's said… shows the transcript**, with the words found for each line marked. If one is wrong or wasn't heard, click the line, then click its first word or drag across its words. Words before the playhead are found too, and **Look from another word…** sets where it starts looking
- **Words that are read out stay on screen until they have been**, in graphics opened from a script or timed from what's said. **Stays after it's been read** sets how much longer
- **A quotation beside a slide's picture.** When a script asks for a quotation "next to the image on slide 4", it opens with that picture, timed to its own words. Any other words in the script can go beside a nearby slide's picture too: choose it from the list
- **Leave out** takes a graphic off the script's list, and **Put back** returns it. **Start again…** makes every graphic in the video from the script again, and can be undone
- **A graphic described in the script** ("Could we have a graphic to show…") opens as a Custom graphic with its chatbot prompt already written: what was asked for, the paragraph it goes with, and what's said when, so the animation can be timed to the voice. It joins **Export all ready** once its code is in. If the cut changes, **Move it with them** moves each moment in its animation with the words it goes with
- **Pictures and clips in the script's folder are found**, so a script doesn't need a PowerPoint. They're matched by number ("Image 6.1.1") or by name, with their captions filled in. If it isn't sure, you choose from a list. Pictures can also be dropped in with the script
- **Clip card**, a new graphic to show while an audio or video clip plays: a title, a picture and a meter that moves with the sound. The clip's sound is in the export, and goes on its own audio track in Resolve and Premiere (install the Premiere panel again for this). When a script asks for a clip to be played, its file is found and the list says how long a gap it needs
- **Join with the one above** makes two or more of a script's slides one graphic: their pictures one at a time, side by side, in a grid or a carousel, each coming in when its slide does. **Separate them** undoes it
- The script's list says from when to when each graphic is on screen. One set to be made another way isn't exported until it's opened
- **Captions from the deck:** a picture's alt text, and any credit in its slide's notes, are offered under its caption. One click uses them, or fills in every picture without a caption. The Slide Rebuilder has a **Caption** box for its pictures too
- If the cut moves after a graphic was placed, the script's list says so, and can move the graphic with its words
- A script's slide with pictures can be made as **just its pictures**: one at a time, side by side, a grid or a carousel. **Background**, in the script's window, sets the colour and background of all its graphics, apart from any you've given their own
- **Made as**, under the Stage card, turns a graphic into another kind with the same content, look and place: a side panel into a full screen or back, pictures side by side into a grid or a carousel, a quote into Text
- **Pictures** has a **Grid** layout for up to nine (2 × 2, 3 × 3), whole or filling equal boxes, and takes up to four side by side (it was three)
- **Clips are transcribed for you.** Anything that uses what's said (**Time from what's said…**, and **From what's said…** in Text and Lower third) now transcribes the clips on the timeline by itself, on your Mac, in seconds. The words are saved on the clip in Resolve. A clip that has a transcript keeps it, and b-roll with its sound removed is left alone. It needs macOS 26; on older versions, **Transcribe in Resolve** works as before

### Fixed
- Text and quotes are timed by their own words in **Time from what's said…**. It was listening for "The text starts", so the first line was never found
- A line that's read out starts on its first word ("What does it mean…" started late), and is still found when a word or two is misheard. Names with accents are matched
- **Long text in the Text graphic wraps to a readable size** in every style. A long sentence typed on one line used to shrink to tiny type unless the style was **Word by word**. Text that only has to shrink a little keeps its lines as typed
- A clip cut into several pieces is counted once in "clips here aren't transcribed"
- What's said is read at the right time from clips with drop-frame timecode
- On the Slide Rebuilder, **Time from what's said…** finds the lines of a step that goes line by line. It was looking for their numbers, not their words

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
