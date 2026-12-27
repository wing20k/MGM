# Motion Graphics Maker: the guide

How to use each graphic and everything else in the app. Installing, running and updating it
are in the [README](../README.md); setting up your organisation's look is in
[Brand setup and team sharing](brand-setup.md).

## The graphics

### Side panel

Bullets on a full-height panel, left or right, from 20% wide to full screen (36% by default). The panel slides in, bullets appear one at a time, and everything slides out together. An optional **Heading** sits above the bullets, larger and bolder with a short rule under it; it arrives with the panel and the bullets fit the space left. **Panel animation** chooses in + out, in only, out only or none; **First bullet after** sets the wait before the first bullet. **Bullets come in** (the text, with images) by **Rise** or **A move** (Coming in only, from the Slide Rebuilder's list, as on the images below; they stay, building up, and moves stay inside the panel's sides). **Images** are optional: chosen, dropped, or picked from a deck. They share one spot under the text, and each replaces the one before (**Cut**, **Fade**, **Slide across** or **A move**) at its own time, like the slides on Slides. **A move** (one image too) brings each in and takes it out by a move from the Slide Rebuilder's list, the same for every image: **Coming in** (Fade in, Fly in from a side, Pop in, Grow in from an edge or the middle, Drop in, Glide in) and **Going** (Fade out, Fly out, Pop out, Shrink out into an edge or the middle, Fall out). Each finishes going just as the next comes in (or as soon as it's in, if the gap is short), the last stays until the panel goes, a caption moves with its image, and moves stay inside the panel's sides. With images, the text is plain, with no bullet markers. **Bullet marker** (under the bullets): a dash, a dot, a diamond, numbers (1., 2., 3.) or none. Each image has its own **Crop** and optional **caption** (up to two lines directly under it, coming and going with it). Images take all the room the words leave; **Image size** (under the images) can make them smaller. **Edit in Slide Rebuilder…** (above the form) makes a Slide Rebuilder copy (see the Slide Rebuilder).

**Panel** (on the Stage card): **Coloured panel**, as above, or **No panel (over footage)**: the heading, bullets and images float straight over the video on the panel's side, with a **Text edge** (a soft shadow to start) so they read on a busy shot. **Width** is always on the Stage card.

**Export:** ProRes 4444 with alpha

### Pop-up box

A box that rises from the bottom, the text appears, then the whole box drops away. Width and height are adjustable. An optional **Heading** sits above the text, larger and bolder; both shrink together to fit. **Heading position** puts it centred, or lined up with the left or right edge of the text's widest line. **Text appears after** sets when the text (heading first) fades in, and **Time between lines** brings the lines in one after another instead of all together. **Lines come in** by **Fade** or **A move** (Coming in only, from the Slide Rebuilder's list, as on the side panel; moves stay inside the box).

**Export:** ProRes 4444 with alpha

### Lower third

A name with up to two lines under it, in one of five **Styles**: **Accent bar** (new ones), **Two-tone** (the name and the lines on plates of two colours, matched in width), **Modern card**, **Editorial line** and **Solid block** (the classic style: the name in the brand's serif font on a solid colour). **Side** puts it on the **Left** or **Right**, and **Width** (on the Stage card) sets how wide it can be; the form says if a line doesn't fit. It slides on from its side, the text appears, and it all slides off together. Lower thirds made before the styles came in open as Solid block.

**From what's said…** (under the lines) puts it on Resolve's timeline where the person starts speaking: put the
playhead just before them, and the dialog shows what's said from there with their first word marked (click another
word to start there instead, after the interviewer's question, say). **Comes in after the first word** (1 s to start
with, remembered) sets how long after it the lower third slides on. **Put it there** moves Resolve's playhead there and
**On the timeline** puts the export there; a later version moves with it. If they say their name ("My name is…",
"I'm…"), it's offered with **Use "…"**, capitalised: the transcript can spell names wrongly, so check it. If the clip
isn't transcribed, that's done first (see **Transcribing** under Timings from what's said).

**Export:** ProRes 4444 with alpha

### Slides

(Called the Full-screen slide in older versions, whose exports start `FullSlide_`; new ones start `Slides_`.) One or more exported slide images on a branded background, or straight over footage, with a drop shadow. Set the time per slide and how slides change: **Cut**, **Fade**, **Slide across** or **A move** (one slide too): each slide comes in and goes by a move from the Slide Rebuilder's list, as on the side panel's images, the first as the graphic comes in. Each slide can have its own time (the box on its row); empty uses the default time per slide. A slide with its own slow zoom (set in its Callouts, or by a suggestion) shows it on its row (**Zoom in ×**); × puts it back to the same as the other slides. Slides picked for text reveals whose text couldn't be split from the picture (pictures or a busy layout get in the way) are labelled **no text reveals** in the deck picker, and the app says so when they're added. Each slide can have a **caption** (the box on its row): it sits under the slide, which shrinks to make room, comes in just after the slide arrives and goes with it (fading out first when slides fade). The length is the slides' times added up. A slide's pictures from a PowerPoint deck can come in as slides of their own (**Show one at a time** in the pictures picker; see the Carousel).

**Captions:** once a slide has a caption, the Stage card has **Caption size** and **Captions** (**Left**, **Centre** or
**Right**) for all of the graphic's captions. Left or right, a caption lines up with its slide's edge; centred, it has
the whole width under the slide.

**Edit in Slide Rebuilder…** copies each slide that came from a deck in Recent decks taken apart, as the Slide
Rebuilder's own deck import does: its title, words, shapes and pictures each a piece where the slide shows them (its
crop kept), in the brand's style on the background, coming and going as the slide did. A slide remade from its words
comes across as its words; a picture that didn't come from a deck, or one whose deck has gone from Recent decks, stays a
picture.

**Remade from its words:** a slide from a .pptx has **Shows** on its row: **The slide's picture** (as it comes in) or **Remade from its words**, its heading and bullets drawn as on a side panel, on the background, so they can be changed (a spelling, a shorter line). It's always your choice; nothing is remade by itself. The heading and bullets start as the slide's own (the first line is the heading) and are edited on the row; **Bullet marker** is the same on every remade slide, and **Text size** (under Look) sizes them. Each bullet comes in at its own time: the slide's text reveals' times if it had one for each, otherwise one after another. Drag a bullet on the timeline, or time them with **Timings from Resolve…** (a marker each, with the slide's extras) or from what's said. **Sub-bullets**: lines indented in the deck come in indented, a little smaller, with a lighter marker (a dash under numbered bullets, which count only the bullets). In the bullets box a tab at the start of a line moves it in, up to two levels: **Tab** moves the line (or the selected lines) in, **Shift+Tab** back out. Each line, sub-bullets too, comes in at its own time. **Pictures beside the words**: a slide with pictures of its own brings its biggest three in beside the words, on the side most of them were on in the deck, with the deck's crops (**Left**, **Right** or **None**). When the slide has more than one, click a picture to put it in or leave it out; they're fitted together in their column (two wide ones stack, two tall ones sit side by side), in the order they're read on the slide. **Add a picture…** puts in any other. The pictures are taken from the slide's deck while it's in Recent decks; if it has dropped off, open it again from Recent decks… or choose a picture. The words take the room the pictures leave, and the pictures come in with the slide. Its picture, reveals and caption are kept but not shown, so **The slide's picture** brings them back; other extras on it still show. A remade slide copies into the Slide Rebuilder as its words and pictures. Not yet: slides from Keynote or a PDF (they have no words to remake), and a slide remade before sub-bullets came in doesn't get them by itself (indent them with Tab).

**Export:** ProRes 422 HQ on the background; ProRes 4444 with alpha over footage. Over footage (**Sits** on the Stage card): no background, ProRes 4444 with alpha, with an **Edge** round the words and shapes in the card's drawer; for something to read against, add a box from Extras behind it.

### Quote

White quote text with quote marks **at the start and end** (or **None**), sized by **Quote mark size** (from the text's own size up to 3×; big marks hang from the top of the line, so the lines stay evenly spaced, with a small gap to the text), and the attribution underneath (name, and an optional role or source). The quote can be **Upright** or **Italic** (the attribution stays upright). The quote appears **All at once**, **Line by line** or **Word by word**; the attribution follows after **Attribution after the quote**. Centred or left. **Layout**: full screen, on a side panel (left or right) or in a pop-up box. Full screen can go **On the brand background** or **Over footage** (under Layout): straight over your video with no background, exported with see-through edges (ProRes 4444), with an **Edge** round everything (Outline or Soft shadow, as on Text; Soft shadow to start) and **Move and size…** to place it on the shot. Pick White under Colour for black words on a bright shot. **Add a quote** (up to three) and **Show them**: **Side by side** or **Stacked** (one above another, centred; both full screen only), at one text size, each coming in once the one before is in (**Time between quotes**, or a quote's own **Comes in after**); or **One after another**, in any layout: each quote takes the whole space in turn, at one text size, and fades as the next comes in. They share the time evenly; a quote's start dragged on the timeline or set by a Resolve marker starts its turn (**Back to even** on its card undoes it). Adding a quote on a side panel or pop-up box chooses One after another, as side by side there shows only the first. Edit in Slide Rebuilder copies only the first quote of quotes one after another.

**Export:** Full screen: ProRes 422 HQ. Panel and box: 4444 with alpha

### Stats

One to three figures (it starts with one; **Add a stat** for more) that count up, each with text before and after (£, %, +), decimals, a **Comma** choice (1,000 or 1000: pick 1000 for a year), a label and a visual that fills as it counts: a **Ring** (for percentages), **Tiles**, **People** or **Rising columns**. **From** (optional) counts from an old value to the new one ("from 12% to 18%"): the visual fills from the old amount, and an **Arrow** (on to start with) comes in beside the figure as the count lands, up or down. "Full ring means" sets what a full ring or grid stands for (100 by default, so 18% fills 18%). **People** draws a person for each of **Out of** (up to 100; more, and ten people stand for it) and colours in as many as the number, one after another as it counts, a part person for a part: 3 out of 10 is three of ten. Up to ten sit in a row, more in rows of ten; on a side panel, where they sit beside the figure, they go in rows of five if that makes them much bigger. The numbers **Count up**, roll like a counter (**Rolling digits**) or **Pop in**. **Colours** for the visuals work as on charts: white, one colour, or multicolour (each stat its own palette colour; click a stat to change it). The figures and labels stay white. Full screen they sit side by side; on a side panel they stack; in a pop-up box they sit in a row (rings only). Full screen can go **On the brand background** or **Over footage** (under Layout): straight over your video with no background, exported with see-through edges (ProRes 4444), with an **Edge** round everything (Outline or Soft shadow, as on Text; Soft shadow to start) and **Move and size…** to place it on the shot. Pick White under Colour for black words on a bright shot. With two or three, **Show them** chooses that (**Side by side** on full screen), **Stacked** (full screen: one above another as rows, each visual beside its figure, as a block in the middle) or **One after another**: each stat takes the whole space in turn, as big as one stat on its own (all at one size), counts up there and fades as the next comes in. They share the time evenly; a stat's start dragged on the timeline or set by a Resolve marker starts its turn, and the form warns if one goes before it's done counting.

**Export:** Full screen: ProRes 422 HQ. Panel and box: 4444 with alpha

### Text

Words over footage (with alpha), or **On the brand background**. **Kind** says what they are: a **Statement** (with an optional **Second line** of a coloured tag and a white bar, when the first is a statement), a **Key term** with its **Definition**, a **Question** with a small line above (such as "Discussion question") and an **Answer** that comes in later, or a **Section title** with a small line above (such as "Part 2"). A statement's lines stay as you type them; a question, key term, definition, answer or section title wraps to fit, across the room there is at the size it ends up, as evenly as the lines allow, so a long question doesn't sit in a narrow column. To keep a line whole, make **Text size** smaller: the lines wrap again at the new size. Any kind can have several lines, up to six: they're a plain list under the kind, each with its × and, after the first, **Comes in after** (or its own time from Resolve markers or the timeline); **Add a line** (or **Add another question**…) adds one. **Show them**: **Replace each other** (each rolls in over the one before, in the same frame) or **Build up** (they stay, one under another, in the one frame, each coming in at its time). The small line above is shared, over them all; an answer or definition shows only with one line. One Style for the whole graphic; the word by word styles are for statements. **Style** (under Kind) says how they come in. With a shape: **Corners** (two corners fly out to frame the words), **Full box** (a line traces round them), **Side rule** (a line draws down and the words slide out from behind it), **Split lines** (a line splits in two and the words appear between), **Underline rise** (a line draws and the words rise from behind it), **Block reveal** (a block sweeps across and pulls away to leave them). Words only: **Plain** (no shapes, they simply fade in), **Focus in**, **Typewriter** and **Stack** (big capitals in the brand font's heaviest weight, packed tight and left-aligned; each line rises in from below, a moment after the one above, and they rise out the same way, or draws in from the left or right; its starred words are **Hollow** unless you choose another mark, as in "DEMAND / for job roles"; if the font has no Black (900) weight on this Mac, the form says so and Stack falls back to Bold). For statements: **Word by word**, **Lines slam in**, and the text followed by its starred words last. `*Stars*` round words mark them **Bold**, **Highlight**, **Underline** or **Hollow** (outlined letters with no fill), in white or a colour. On the Stage card, **Sits** (Over footage or On the brand background), and in its **Size and place** drawer **Position** (over footage: click one of nine places on a little screen; the word by word styles sit centred or left instead, chosen under Style). At the bottom of Content, folded into **Colours and edge** (its line says what's set), **Text colour**, a colour for the shape, the starred words, the tag and bar colours and **Text edge** (an **Outline** or a **Soft shadow**, with its own strength and colour). **Close on a picture** (Corners only): at the end the words go and the corners glide in to frame a picture, such as a logo or a QR code (choose one, or drop it anywhere in the window), on a white card unless you pick **None** (keep the card for a QR code: it needs a light border to scan), with optional **Words under it**; **Picture card** and **Picture size** beside the picture. It comes in 1.5s after everything's in, has its own row on the timeline to drag, and stays until the graphic goes. Text that was made as Kinetic text or Framed text opens here looking as it did. The form says if the graphic is too short.

**Export:** ProRes 4444 with alpha over footage, 422 HQ on the brand background

### Callout

Points at something in a video, on a see-through frame. Add a still from the footage (only a guide, never exported), here or with the preview's **Video frame** button, then add callouts in the **Extras** tab (callouts are extras): a **Box** or **Circle** with **A line to a spot** or **Words inside**, a **Label**, a **Spotlight**, an arrow, a hand-drawn circle… Over footage, a box or circle with a line **draws on**: a marker appears at the spot, a line runs to the box, and the outline traces round from two opposite sides, then all of it draws off again. Drag the box and the spot's handle wherever you like on the preview: the line works out its own direction. Content lists them with their times (click one to change it), and says if the last goes after the graphic ends. **Timings from Resolve…** under Timing starts each on its marker, keeping its length. If the footage moves, track the exported clip in Resolve (Fusion's Tracker, Match Move): the whole callout moves together, so leave room round it.

**Export:** ProRes 4444 with alpha

### Chart

A bar chart with several columns (series: a first line naming them, "School, 2023, 2024") shows **The columns** **Side by side**, or **One after another**: the bars grow to the first column's numbers, then move to each next column's, with its name shown large under the title and the scale fitting them all. Each column holds 1.5 s; drag its time on the **Columns** row, or mark the changes in Resolve in a colour of their own (**Column changes** in Timings from Resolve…).

Numbers on a bar, line or pie chart are **Shown as** 1,240, 1,240.5, 1,240.50 or short, **1.2k** (12.4k, 1.2m, 3.1bn), on the bars and the scale alike.

Full screen, with an optional title over up to three charts or stats side by side (**Add a chart, stat or picture**; each can have its own title and comes in after the one before, and side by side each can be **Narrow**, **Normal** or **Wide**; **↑** and **↓** on each change their order, taking its own times with it). A **Stat** is one figure like those on the Stats graphic (number, label, ring, tiles or columns, white or a colour), counting up, rolling or popping in. A chart is a **Bar** (upright or sideways, growing together or one by one) **Line** (draws from left to right, each point and value appearing as it's reached) or **Pie** (a pie or doughnut whose slices sweep round, with the names in a key or beside the slices and values as % of the total or the numbers; with **After** set to %, numbers that add up to 100 or less are percentages of the whole circle, shown as typed, with any rest of the circle as a faint slice, and the form warns if they add up to more), from data typed as "label, number" lines or pasted from Excel. **Several series** (bars and lines): start with a line naming them (`Year, Home, Overseas`, or a row of names pasted from Excel), then a label and a number for each on every line. Bars sit side by side for each label (one under another, sideways), lines draw together, a key under the title names them, and each has a colour (**A colour each**, from a palette; click a name to change it). A missing number is left out; growing one by one, each label's group grows together. A pie shows the first series. **Import a chart from .pptx…** brings in a real PowerPoint chart's numbers (all its series for bars and lines, the first for a pie; percentages come in as %; pies and doughnuts come in as pies). **Colours:** white (shades of white on a pie), one colour, or **multicolour** from a palette (Bright, Soft or **Brand**: the brand's own colours, leaving out its light ones and near-blacks, which wouldn't show; charts made with an older version's own brand palette open with Brand), where clicking a name changes that bar or slice. Colours come from the swatches, **More…** (the Mac's colour picker, with a wheel, sliders and an eyedropper) or a hex code; colours you pick yourself appear under **Recent** on your Mac. **Solid** or **see-through with a bright edge**. A colour close to the background gets a thin white edge, and the form says so. **Picture** puts any picture (an image, or a page of a PDF or deck) in the panel and reveals it with a wipe: up, right, down, left or a fade. It has a **Crop**, a **Size** (25–100% of what fits; for bigger, make its panel Wide), a **Slow zoom** in or out (click the thumbnail to mark the spot it zooms about) or between **Boxes** (a start box and an end box, as on a slide: choose one, click the thumbnail to place it, and set its size) and a **shadow** that can be turned off, for a picture with a see-through background. | Full screen can go **On the brand background** or **Over footage** (the Layout on the Stage card): straight over your video with no background, exported with see-through edges (ProRes 4444), with an **Edge** round everything (Outline or Soft shadow, as on Text; Soft shadow to start) and **Move and size…** to place it on the shot. Pick White under Colour for black words on a bright shot. Thin gridlines and axis numbers are hard to see on a busy shot. | On a **side panel** (the Layout on the Stage card), over footage like the Side panel: several charts sit one above another. **Show them** (under the list, with two or more charts) chooses that (**Side by side** on full screen, or **Stacked**: one above another, each wide and short, best for sideways bars and lines) or **One after another**: each chart takes the whole space in turn and fades out as the next comes in, under the main title, which stays. They share the time evenly; the timeline's **Charts** row shows the turns, and dragging where one changes to the next sets it (Resolve markers do too). The form says if a chart goes before it has finished coming in.

**Range** (a chart kind beside Bar, Line and Pie) shows where each row's numbers fall on one scale: a label, a note under it if you like (any cell after the label that isn't a number, such as "1,736 videos"), then one to five numbers. **1**: a mark. **2**: a bar from low to high. **3**: a line from low to high with a mark at the middle. **4**: a line with a bar over the middle two. **5** (for example the 10th, 25th, 50th, 75th and 90th percentiles): the line, a see-through bar over the middle half and a mark at the middle, as a box-and-whisker chart. The mark comes first, the bar grows out from it and the lines draw out to the ends, while the value counts up beside the mark (a bar's ends show as "20% – 45%"). **Show values as** **Numbers** (with Before, After and Decimals), **Short (1.2k)** or **Minutes (m:ss)**, for times: numbers are minutes (10.85 shows as 10:51), and times can be typed as 10:51. **Scale up to** sets the top of the scale (anything past it stops at the edge and the last number gets a +); empty, it's just above the highest. **A line saying how to read it** puts a sentence under the title, filled in to suit the numbers there are, to change. Rows come in **one after another** to start with (under Timing; each has a row on the timeline and takes a Resolve marker), or **all together**. Colours are a colour each to start with.

**Highlight** (bars, lines, pies and ranges, in each chart's card): pick a label, and it stays as it is while the rest fade back; on several series, that label's group. **From the start**, or **At a time**: lit just after everything is in, with a **Highlight** row on the timeline to drag, or from a Resolve marker of its own colour (**Highlight** in Timings from Resolve…; marking it there switches it to At a time). **In another colour** turns it to a colour of its own as it's lit. A highlighted pie slice moves out a little; a highlighted point on a line grows. If the label is changed in the data, the form says nothing is highlighted.

**A line across** (bars, lines and ranges): **Target**, at a number you give, or **Average**, of the numbers drawn (the first series', or a range's middles). It draws in, dashed, once everything has come in, with its words and value at the end ("Target 25%", or your own **Words**). The scale makes room for a target above the highest bar.

**Export:** ProRes 422 HQ, or ProRes 4444 with alpha on a side panel

### Table

Full screen, with an optional title over a table whose rows come in one after another (or its columns, optionally with all the headings first, or all at once), from rows typed or pasted from Excel or Word (cells separated by tabs, or by \|). The first row can be **headings** (on a white band in the background colour) and the first column **bold**; rows have **lines between** or **shaded bands**. The text is as big as fits (up to 40 px at 1080p). **Import a table from .pptx…** (or dropping a .pptx) lists the deck's real tables; the slide's title comes in as the title. A table that's a picture can't be read. **Add a table** puts a second one beside the first (or under it, when either is wider than three columns), each with an optional heading, at one text size; it comes in once the first is in (**Time between tables**, or its own **Comes in after**). | On a **side panel** (the Layout on the Stage card), over footage like the Side panel: two tables stack, and it warns past three columns.

**Export:** ProRes 422 HQ full screen on the background; ProRes 4444 with alpha on a side panel or full screen over footage (under Layout, with an **Edge**, and **Move and size**, as on a Chart).

### Timeline

Full screen, with an optional title over a line that draws along, and a point for each date: its dot, date and words come in as the line reaches it. **Across** (dates above the line, words below) or **Down** (the line on the left, each date and its words beside the dot). Each point has its own row (date, words, optional detail) with ↑ ↓ to reorder and × to remove, up to 10, spaced evenly in order. **Comes in after** is a point's wait since the one before (empty uses **Time between points**); the line slows or speeds to arrive on time. **The line** either **Flows** (always moving towards the next point) or **Stops at each point**: it rests there, so every wait is a still frame to cut or freeze on in Resolve, and only moves for the **Travel time** before the next. Each end of the line can be **Plain**, a **Spot** or a **Bar** across it, and the end can be an **Arrow**. **Paste points…** turns lines of "date \| words" into rows. The dots can be white, one colour or **multicolour** (as on Stats); the text stays white. An optional **note** in a box comes in at the end, with its own wait. If the graphic is too short for the timeline to draw, the form says so and offers the right length. **Add a timeline** adds a second, each with an optional heading: stacked when across, side by side when down, spaced alike so they line up. It draws once the first is done (**Time between timelines**, or its own **Comes in after**); the note comes after both. | On a **side panel** (the Layout on the Stage card), over footage like the Side panel: it always runs down, and two timelines stack.

**Export:** ProRes 422 HQ full screen on the background; ProRes 4444 with alpha on a side panel or full screen over footage (under Layout, with an **Edge**, and **Move and size**, as on a Chart).

### Era timeline

On the **Timeline** tab, switched with **Points / Eras** at the top of the form (each keeps its own work; files are still named `EraTimeline_`). Full screen: a line across the frame split into **eras**, each in its own colour, with an optional title. Each era in turn: its stretch of line draws, a ringed marker pops on, its card (dates such as "1950 > 1980" and a name) comes in on one side of the line, and its **events** tick on one by one on the other side, each with a date and a few words. The sides swap with each era, so cards and events never clash. Up to five eras; an era can have no events. **Paste eras…** takes `## dates | name` lines with `date | words` lines under each; **Import from .pptx…** puts a slide's dated lines in as one era's events, to split up. **Time between events** and **Time between eras**, or an era's or event's own **Comes in after**; each era and event has a marker on the timeline. Colours from a palette, or one picked per era; a colour close to the background gets a lighter tint and white edges. More than 12 events gets small; the form warns.

**Export:** ProRes 422 HQ on the background; ProRes 4444 with alpha over footage (**Sits** on the Stage card, with an **Edge**, and **Move and size**).

### Flowchart

Steps in boxes joined by straight arrows, **across** (up to 6) or **down** (up to 8), full screen or on a **side panel** (down only). Each step has its box words, and optionally words under it (across) or beside it (down) and words on the arrow to the next; any step can have all, some or none. **Come in one by one** (each arrow draws just before its box) or **All there, lit in turn**, the highlight moving on (**One lit at a time**) or filling up (**Each stays lit**). Boxes solid or outlined; box, arrow and highlight colours are choices; on the background or **on a card** with a shadow, like a map, in a colour of your choice. Each step's wait, its marker on the timeline and Timings from Resolve markers work as timeline points do. Plan: `docs/archive/flowchart-brief.md`.

**Export:** ProRes 422 HQ full screen on the background; ProRes 4444 with alpha on a side panel or full screen over footage (under Layout, with an **Edge**, and **Move and size**, as on a Chart).

### Carousel

Full screen: images in a **Row** that glides along, or on a **Ring** where the side images turn away as if on a wheel. Each image in turn comes to the centre, large and bright, and is held there; the others are smaller and dimmer, fading towards the edges. Images keep their own shape (portrait, landscape or a mix) at a shared height, no wider than 60% of the frame, with a **Crop** each. An optional title above, an optional **caption** under the centre image (it comes in after the image arrives and goes before the next turn). **Time on each image** (or an image's own time beside it), **Turn between images**, and **After the last image**: stop on it, or turn back to the first. **Slow zoom on the centre image while it's held** (under Timing) is off unless ticked. Images come from drops, **+ Images…** or **+ From a deck…** (pick slide pictures). From a PowerPoint deck, a slide's **pictures** button (on slides in the deck picker, on Slides or the Carousel) takes out the separate pictures on that slide at full quality. For several slides, click them and use **Pictures from these slides…** to see all their pictures together. In either case: tick the ones wanted (ones that look like decoration, such as a tiny logo, a background or a picture on many slides, start unticked) and **Make a carousel**, **Show side by side** (up to three on the Pictures graphic), or **Show one at a time** (each picture as its own slide on Slides, to caption). They go on the end of the carousel, cropped as they were on the slide (**Crop** › **Reset** gives the whole picture), with their alt text as captions if you tick that. Its length is worked out from the times. A picture too small for the size it's shown at gets a badge on its thumbnail (see Picture quality below). Each image is a bar on the timeline: its markers change when it arrives and how long it's held. **Extras** on an image's row opens the Extras tab with the preview on that image (see Extras on a carousel below).

**Export:** ProRes 422 HQ on the background; ProRes 4444 with alpha over footage (**Sits** on the Stage card, with an **Edge**).

### Pictures

Full screen: one to four pictures **side by side**, or up to nine in a **Grid** (**Layout**, on the Stage card; **Columns** is worked out unless you choose, and **Fill** trims pictures to boxes all one size), at one height, each keeping its shape, with an optional title above and an optional **caption** under each (up to two lines; the form says if one is cut off). Each has its own **Crop**. They come in **All together** or **One after another** (**Time between pictures**, drag its marker on the timeline, or **Timings from Resolve…** under Timing: a marker for each picture, or one for them all together; pictures after the last marker follow at the time between), by a **Fade**, a **Cut**, a **Wipe** (up, right, down or left) or **A move** (Coming in only, from the Slide Rebuilder's list, as on the side panel; they stay until the end). From a deck: click the slides, use **Pictures from these slides…**, tick up to three and **Show side by side**. Images can also be dropped or chosen. **+ From a deck…** then **Add** brings in whole slides.

**Export:** ProRes 422 HQ on the background; ProRes 4444 with alpha over footage (**Sits** on the Stage card, with an **Edge**).

### Slide Rebuilder

A PowerPoint slide taken apart, or any pictures and words put together: its pictures and words come in as separate **pieces** on the brand background, each moved by its own **steps**. Drop a .pptx (or **Choose a deck…**) and click the slide to rebuild; it suits a plain slide of photos as well as one of drawn pieces, to animate them or just move them round. Files are named `SlideRebuilder_`. Pictures keep the deck's own files (drawn icons stay SVG, so they're sharp at 4K); words are redrawn in the brand font, fitted to their box. The slide's own animation comes in as the first steps (fly in, appear, fade, zoom, wipe, spin, motion paths), timed from its clicks; **Drawn shapes** come in too, from the slide or its SmartArt: boxes, rounded boxes, circles, triangles, diamonds, arrows and chevrons, and shapes drawn by hand (from their own outline), each with any words inside it, in the deck's own colours. Pictures inside shapes (an icon in a SmartArt tile) come in as pictures, words set in capitals stay in capitals, and the words in one SmartArt share a size, as in PowerPoint. In **Edit layout…** a shape's **Fill**, **Outline** (and its width) and **Words** colour can be changed (the swatches, More… or a hex code, or None), and **Back to the deck's colours** puts them back. **Add a shape…** adds a box, rounded box, circle, arrow, chevron, triangle or diamond in a brand colour (a panel behind the content, say), and **To the back** / **To the front** send any piece behind or in front of everything. **Shadow round its shape** gives a shape or picture a soft drop shadow. **Groups:** Shift-click other pieces, then **Group these**, and the pieces move and resize together in the layout (each keeps its own steps); **Ungroup** splits them. Each SmartArt item (a tile, its icon and its words) comes in already grouped (item-1, item-2…), and the chatbot can move a whole group in its layout changes, to turn a row into a column, say. A picture's **Colour** is **Its own**, **White** (Black on White) or **A colour**, for icons and cut-outs, and words have a **Colour** too, for words on a light shape. The chatbot's plan can do the same: add shapes (`add`) and change colours and shadows (`colours`), each listed with a tick box under Check the plan. A shape filling the whole slide is its background, so it's left out, as is anything that can't come in yet (lines, charts, tables, video); they're listed under the slide's line, with shapes the app draws as a plain box. **Edit layout…** shows the frame with every piece where it sits before anything moves: drag a piece, or its corner to resize it (pictures keep their shape); rename it, change its words and text size, move it forward or back, flip it, delete it, **Add pictures…** (any picture, SVG too, or drop them on the window), **Add words** or **Add the logo** (the brand's logo, as in Extras: see **The brand's logo** under Extras). Dark one-colour icons come in **In white** (black on White) so they show on the colours; the button switches between that and their **Own colours**. **Show the slide behind** puts the deck's picture of it faintly under the pieces. **Click a piece to see where its steps take it**: a faded copy, labelled with the move and its time, shows where it flies in, glides in or drops from, where it comes in if it's put somewhere else, and where a move, fall or fly-out ends, with a dotted line along the way. **Drag a faded copy** to change that place; there's room round the frame for places off it. An end put down **on top of** another piece (its bottom at that piece's top edge, a piece that's showing then) lands **onto** it, so it follows that piece when the layout changes; put down anywhere else, even over a big piece such as a tree, it's just that point. Fly in can come from any point as well as a side or corner. **Add a step…** under the piece's steps adds one at the end, with a place to drag for Move and Fall. **Animate with a chatbot…** gets a better animation from your own chatbot (Gemini, ChatGPT, Claude), by copy and paste: nothing is sent from the app. **Copy the prompt** (what the job is, what makes a good animation, every move the app can play and the answer format, then this slide's pieces, words and steps now, and its speaker notes unless you untick them) and **Copy the picture** (the layout as it is, each piece labelled by name, with pieces that come in later also shown on their own underneath; **Save picture…** if copying it doesn't work), paste both into a new chat, then paste its whole answer back and **Check the plan**. What can't be used is listed, with **Copy these for the chatbot** to paste back. Layout changes it suggests (moving or resizing a piece, leaving one out) are listed to untick. Its idea and its wishes (things the moves can't do yet) are shown. **Use this plan** replaces the steps, and Undo brings them back. Each **step** is a piece, a move, when it starts (**at**) and how long it **takes**: **Coming in**: Appear, Fade in, Fly in (from a side or corner), Pop in, Grow in (from an edge), Drop in (pops in at a point, or comes from straight above, and falls), Glide in. **Moving**: Move (straight or on an arc, to a size, with turns) and Fall (under gravity, straight down if the place is below it, with a small or big bounce). **Emphasis**: Pulse, Wobble, Jump, Spin, Glow. **Going**: Disappear, Fade out, Fly out, Pop out, Shrink out (into an edge or the middle, the reverse of Grow in), Fall out. Places are **next to another piece** (onto, above, below, left of, right of, in place of) or a point, so steps still work when the layout changes; Appear, Fade, Pop and Grow can bring a piece in somewhere other than its place. A piece whose first step brings it in isn't there until then. **One line at a time:** words with several paragraphs (a list typed into one box in PowerPoint, say) can come in, go or be emphasised a line at a time, as PowerPoint's By paragraph does: tick **One line at a time** on the step, and set the gap between lines (**every**, 1 s to start). The box stays where it is, so nothing else moves. Each line is its own row on the timeline and takes its own Resolve marker; a new gap puts every line back on it. **Split into lines** (in **Edit layout…**, on the words) makes a piece of each paragraph instead, where it sits and at the same size, for lines that each do something different: the words' steps go to every line (an entrance one line after another, a second apart; a step that went one line at a time, at each line's time), and the first line keeps the steps aimed at the words. The chatbot can ask for one line at a time too. Each step is a row on the timeline: drag the middle to move it, its end to change how long it takes, or its start to start it sooner or later with its end staying put. **Timings from Resolve…** (under Timing) takes a marker for each moment a step starts: steps that start together share one, and a step that starts as another ends (PowerPoint's After previous) follows it, so you mark the clicks; steps past the last marker keep their gaps, and the last marker can be where it ends. **Goes** (on the Stage card): **On the background** (ProRes 422 HQ) or **Over footage** (no background, ProRes 4444 with alpha; the layout editor shows checks behind the pieces, and the chatbot is told). **Layout** (on the Stage card): **Full screen** or **Side panel**, **Left** or **Right**, 20–100% wide (36% to start), as the Side panel's: the pieces are laid out in the panel, which slides in on the background with everything on it and out again, over footage (ProRes 4444 with alpha), and moves stay inside its sides. Switching to a panel scales the pieces down to fit its width, keeping their arrangement, for you to rework in **Edit layout…** (which shows the panel's shape) or with the chatbot, which is told it's a tall, narrow panel ("make it a column"); switching back scales them back. A new panel width keeps each piece's size. A slide taken from a deck while it's on a panel is fitted into the panel the same way. **Edit in Slide Rebuilder…** (above the form of a side panel, pop-up box, lower third, quote, Pictures or Slides) makes a Slide Rebuilder copy of that graphic, for moves it can't do: its words, pictures and background become pieces where it draws them (a panel's or box's background is the brand background as it shows it, so it matches; a heading, each bullet and its marker, each line of a quote and its marks, each caption, the lower third's name and lines), and its timings become steps (a panel, box or lower third flies in and everything flies out with it; words fade in at their times; images and slides change as they did, Slide across on a side panel becoming a fade). A side panel, box or lower third goes over footage; full screen stays on the background. The copy is named as the graphic and replaces what's in the Slide Rebuilder (it asks first; Undo brings it back). The graphic stays as it is, and later changes to it don't reach the copy. If the graphic's timings run past its end (five images at 3 s each on a 10 s panel, say), the copy is made long enough for them, and the line under the button says how long; nothing is left off. Not copied: maps, Slides' callouts and slow zooms (the form says which), and a Pictures wipe, which grows in from its edge instead. Fades in a copy start a touch quicker than in the graphic. Text and the data graphics aren't offered: their animation can't be taken apart into pieces.

**Export:** ProRes 422 HQ, or ProRes 4444 with alpha over footage or on a side panel

### Clip card

Something to look at while a clip plays, such as a song or a recording: its title, a picture and a meter that moves with the sound, full screen on the brand background. **The clip's sound is in the export**, and the card lasts as long as the clip. **Choose the clip…** takes a sound file (WAV, MP3, M4A, AIFF, FLAC) or a video (MP4, MOV), up to ten minutes, or drop one in. From a video it uses the sound, with a frame of it as the picture; **Change the picture…**, or dropping a picture on it, puts a better one there. With no picture, it's the title and meter. Under Timing, **Start the clip at** and **Play** use part of it; one that's cut short fades out. **Hear the clip**, on the preview, plays it as you watch.

In Resolve, its picture goes on a free video track and its sound on a free audio track from A2 down (a new one, **Graphics sound**, if there isn't one), linked together, so nothing on A1 is touched. Exporting it again replaces both. Premiere does the same, once its panel is up to date.

**Export:** ProRes 422 HQ with sound, or MP4

### Custom

Drawn animation from code your own chatbot writes, for what the other graphics and the Slide Rebuilder's moves can't do (a volcano erupting, a line being sketched, particles, a whole illustrated scene). **Style**: **Free rein** (new ones) lets the chatbot paint a whole scene of its own, with its own sky, colours, lighting and camera moves, shown as a card with rounded corners and a soft shadow on the background (or over footage), with the logo and any title outside it, or drawn **straight over footage** with no card (below); **Brand** has it draw simple shapes straight on the background in white and the brand's colours, like the other graphics (Custom graphics made before Free rein stay on Brand). The prompt changes with it, so copy it again after switching. Describe it under **What should it show?**, add any **Pictures** for it to use (artwork the chatbot should see, attached to the chat too), set its length on the Stage card (the code is timed to it; the line in step 1 says the length, colour, Goes and animation the prompt gives), **Copy the prompt** (what the job is; on Brand, the brand colours for the background chosen; the brand's font and the smallest size words can be, the style, the length, the rules the code must keep and a short example) and paste it into a new chat with the pictures attached. Once there's code (an example, or one you've tried), **Copy the prompt with this code** puts it in the prompt as the starting point, so the chatbot changes what's there rather than starting again: load an example, rewrite **What should it show?** for the change you want ("the wall builds as now, then five photos come forward one at a time"), copy, paste into a new chat. Paste its answer back (all of it, or just the code) and **Try it**: the preview plays it on the brand background, with the optional **Title** above. If it fails, the form says why and on which line, and **Copy this for the chatbot** gives the words to paste back. **Flashing:** a moment after the code or a setting changes, the app plays it through on its own and counts flashes (a quarter of the screen or more going clearly brighter and darker again). Over the broadcast limit of three in any one second, it says when, with **Copy this for the chatbot**; from two to three, it says so quietly. It's the app's own measure, not a certified check (for broadcast, a Harding test), and it doesn't look for flashing red. **3. Adjust it:** the prompt asks the chatbot for a **settings** list (each label's words, text sizes, the place of each main part, the main colours, when each part comes in), which the form turns into controls, grouped as **Places**, **Words**, **Sizes**, **Colours** and **Times and numbers** (folded until one is changed): sizes and numbers are sliders, words are boxes, colours are the swatches, times are seconds, and places are moved in **Move things…** (the preview's frame with a dot to drag for each). Code that reads a setting the long way (`info.settings.caption.words` rather than `info.settings.caption`) still works. **Reset** puts one back to the code's own; changes are kept by name, so a corrected paste that keeps the names keeps them. If a time goes past the end of the graphic (often a length left shorter than the code was written for, say after Clear), a note above the settings names it and Times and numbers opens. Code that came without settings gets **Ask for settings**, a message to paste back to the chatbot; on Free rein there's also **Ask for more settings** when it has a few, for the same scene with a fuller list (on-screen words, when each beat happens, a place for the main subject and for each block of words or other thing worth moving, so each gets a dot in Move things, the subject's size, the mood colours, amounts like rain or stars). **Text size** (on the Stage card) scales every word the code draws, settings or not. **Goes** (on the Stage card): **On the background** (ProRes 422 HQ) or **Over footage** (no background, ProRes 4444 with alpha). On Free rein, Over footage is **on a card** or **Straight over footage**: no card, and the code has the whole frame, with the footage showing wherever it doesn't draw (something drawn as if on the lightboard, labels on a shot; describe it under What should it show?); any title sits at the top as usual. **Animation** fades the whole graphic in and out; the code does the rest. The code is told the length, animation, colour, Goes, Style, title, description and pictures, so if any change after you copy the prompt, step 1 says which ("length 6s → 10s") and the button becomes **Copy the prompt again**. It remembers what you copied while the window is open, through Try it and Clear the code; a template, Undo or Clear forgets it. The code runs sealed off: it can only draw, with no network and no way into the app or your files, and a frame that takes more than 4 seconds (10 on Free rein) stops it. An export with code that fails stops with the reason. A **Team** template of a Custom graphic takes its code with it, and the code runs sealed off on every Mac just as when pasted.

**Photo set** (under Pictures): lots of photos for the code to use as a set, such as a year's screen grabs for a wall. **+ A folder…** takes every picture in a folder, in name order; **+ Photos…** takes several at once; hover over one to take it out, or **Remove all**. Up to 200, each made smaller as it comes in (768 pixels on the long side), so a folder of 4K grabs takes seconds and little space. They're **not** attached to the chat: the prompt tells the chatbot how many there are and their shape, and asks for code that works with any number, so adding or taking out photos later doesn't need a new prompt. They're kept with the graphic like any picture, and a look-only template leaves them out. They're for tiles, thumbnails and cards: at 768 pixels, one filling the screen looks soft.

**Show example** has one of each kind of job, each with its settings and the description it would have come from, so you can copy the prompt and ask your chatbot for a variation ("the same, with three steps"): **Drawn on the shot** (straight over footage: a circle and an arrow draw themselves on with words; move them in Move things), **A cycle** (Brand: four steps round a circle, lit in turn by a dot going round), **Filling up** (Brand: a grid of figures, some filling in to show a share, with big words), **An illustrated scene** (Free rein on a card: the sea at dawn), **A wall of photos into the year**, **Photos pinned to a board** and **A film strip** (photo sets, below). On Brand, the highlight colour changes by itself if it would be lost on the background you've chosen. The photo-set ones keep a photo set that's already there, even after trying an example that doesn't use one, and draw stand-in pictures until you add one; with your own photos they're yours, so they export. **Photos pinned to a board**: polaroids drop onto a corkboard one after another, tilted, and are pinned (3 or 30 work). **A film strip**: two strips of film run across the shot with the photos as frames, the footage showing through the sprocket holes, slowing to a stop.

**A wall of photos into the year**: an end-of-year wall. Add a photo set (before or after: the example keeps it) and they pop in to a full-screen wall, then fly into the year as 3 × 5 pixel digits while the rest fall away, with a shine across it; straight over footage, 10 seconds, ProRes 4444. Without photos it shows brand-coloured tiles. Under **3. Adjust it**: the number (digits only), when the wall is full, when the number starts and the shine, the columns (0 fits the photos), the number's width, gaps, corners, the light edge, the slow push-in, beats per minute (tiles land in groups on the beat) and the shuffle (which photos end up in the number). With your own photos added it's yours, so it exports.

**Export:** ProRes 422 HQ, or ProRes 4444 with alpha over footage

## What every graphic shares

**Extras** (its own tab, on every graphic): **Add** a **Box**, **Rounded box**, **Circle**, **Line**, **Arrow**,
**Words**, **Hand-drawn circle**, **Hand-drawn highlight**, **Label** or **Spotlight** on top of the graphic, and on a
slide in Slides or a carousel image a **Zoom** (the slide zooms in on that area and back out) or **Reveal** (the area is
covered in the colour round it, **Match to the slide** finds it, and uncovers at its time: **Fade**, **Wipe across** or
**Wipe down**, taking **Takes**). **Picture…** adds a picture from this Mac (a photo or icon), **Map…** a map and **Logo** the
brand's logo (see below),
each at its own shape: a corner sizes it keeping that shape, and it moves, turns, sits behind and comes in like the
others. Its settings have **Replace…** and **Crop** (a map has **Edit map**), **Colour** for a see-through one (its own,
white or a colour) and **Shadow**. On a slide in Slides or a carousel image it goes on the one on the preview, as other
extras do. Older graphics' callouts open as extras, looking as
they did. A **Label** has the callout label's looks (**Solid box**, **Outline only**, **Dark glass**, **Accent bar**,
**Pill**), **Text size** and **Comes in**; a **Box** or **Circle** can have **Words inside**. Sizing a label, or a
box or circle with words, by a corner sizes its words with it, and **Fit box to text** makes its box just big enough
for its words (with the playhead where it shows). **Align** puts the words of **Words**, a label, or a box's or circle's
words **Left**, **Centre** or **Right** in their box (words and boxes start centred, labels left). Dragging an extra
snaps to the safe areas, the middle, and the edges and middles of the other extras on the same picture; hold ⌥ to
place it freely. A label, box or circle can
have **A line to a spot** (**Straight** or **Bent**, ending in a **Dot**, **Diamond**, **Arrow** or plain): drag the red
handle on the preview to where it points. A box or circle with words or a line draws itself on as a callout's highlight
did. **Spotlight** darkens everything round it, as a **Box** or **Circle**. A new **Hand-drawn circle** uses the **Clean** pen:
one smooth white line, a little tilted, going a little more than once round without closing, with a **Faint
dark edge** so it reads on a bright shot, as Custom's Drawn on the shot example. **Wobble** sets how uneven it is (Neat is
an even oval). **With an arrow** adds an arrow curving to it from a red handle you drag on the preview, drawn on after
the circle, with a **Bend** (and **Flip the bend**); **Words at its tail** write in from the left there, and the arrow
starts at their edge. An **Arrow** (or **Line**) has a **Style**: **Straight**, or **Drawn**, the same curving line with an
open head and the faint dark edge, with its own **Bend**; new arrows start Drawn. Lines and arrows have a
**Thickness**. The **Marker** and **Pencil** pens look
like a marker on paper: an uneven, tilted loop that comes in on a tail and flicks off past where it began, so
the ends cross (**Goes round** once or twice), or a highlighter stroke across words (size its box to them; it
starts behind them, see-through yellow). **Marker** is a dry, streaky stroke tapering at both ends; **Pencil** is
thinner and finer. **Thickness**, **How rough** (rougher is looser, with longer tails) and **Draws on in** (how
long it takes, for anything that draws itself on); each keeps its own wobble. Each is a row in the list (when it comes in, ↑ ↓ to order them, as they're drawn: higher is underneath, and ×); click one, or
click it on the preview, and its settings show underneath: the words (they fill their box: a corner makes them
bigger or smaller), **Filled** or
**Outline**, the **Colour**, an **Outline** round it (a colour and width), how **Solid** it is, **Sits** **In front** or **Behind** (behind over footage
is just over the footage; on the brand background, just over the background, under everything else),
**Comes in at** and **Goes at** (empty goes with the graphic), and how it comes in and goes (the Slide
Rebuilder's moves; lines, arrows and outlines can **Draw themselves on** instead). While the tab is open,
the preview shows each one's box: drag to move it, a corner to size it, the round handle above it to
turn it (or **Turn**), or a line's end to change where it runs, with the same snapping as Place (⌥ for free). Each has its own row on the timeline to drag. They sit
on the frame, so moving the graphic with Place leaves them where they are. On **Slides** and
**Carousel**, **On** pins one to a slide (or image) instead: added while a slide is on screen, it goes on that
slide. Pinned, it's drawn on the slide's picture, follows its crop and slow zoom, moves with it in the list (and
goes with it), and its times are from when the slide comes in; it goes with the slide unless given its own end.
Switching **On** keeps it where it is on screen, if that slide is showing in the preview.
Move the playhead to its slide to drag it on the preview. The tab's name shows how many.

**The brand's logo** (**Logo** in Extras, **Add the logo** in the Slide Rebuilder): the brand's own logo file (from
**Settings › Brands**), cut to its drawn edges, so its box is the logo itself. It comes in the version that reads on the
graphic's colour (the brand's logo for dark backgrounds on a dark colour, for light ones on White), and follows if the
colour or brand changes. **Version** can fix it to the one **For light** or **For dark** backgrounds instead, for one over
footage; **Logo** picks **Primary** or **Secondary** when the brand has both. It starts a sixth of the frame high, in the
middle, with no shadow. With no logo in the brand it shows as a dashed outline until one is added. There's no Logo
graphic: an intro or end card is a Slide Rebuilder layout (the logo, words, a shape behind), and a corner bug is best
added in your editor, from the brand's logo file.

**Place** (in the Stage card's **Size and place** drawer, on graphics that float over footage: Text over footage, the pop-up box, lower third,
quote and stats in a box, and Custom on a card over footage): **Move and size…**
pauses the preview where the graphic is in and draws a dashed box round it. Drag the box to move it, or
a corner to make it bigger or smaller (it keeps its shape, and settles at 100% near it), or the round handle
above it to turn it (it settles on 15° steps; **Turn** sets it exactly). It snaps to
the safe areas and the middle (the line shows); hold ⌥ to place it freely. It stays on the frame.
**Size** fine-tunes it, **Back to its place** puts it where its layout does, and **Done** (or Esc)
ends it. The export matches the preview. Side panels and full-screen graphics don't move.

**Animation** (every graphic): **In + out**, **In only**, **Out only** or **None**. Without
the entrance the graphic is already in place on the first frame; without the exit it
stays to the last frame. Text and bullets still appear on their own timing either way.
For Slides, the in and out are the first slide fading in and the last
fading out; the background is always there.

**Backgrounds** come from the brand. Every brand has **Subtle gradient** (a gentle gradient of the colour) and **Solid colour**, and a brand can add its own background images in **Settings › Brands**, in named sets (such as Plain and With Circles), with an image for each colour or one for them all. The **background** on the Stage card lists them, and the brand says which a new graphic starts on. Each panel is filled with the background anchored at its bottom-right corner, so the same part of the picture always shows. **White** (or any colour light enough) works on every graphic: what's white on the colours is drawn in the brand's dark ink on it (words, lines, bars, dots, boxes, table headings, slide captions), and a callout on a slide or carousel is dark rather than the brand colour. Over footage, Text and its tags stay white as before. Choices that say **White** (bars, rings, dots, words) say **Black** on it. A brand can also have a **corner watermark**, turned on or off for each graphic on the Stage card.

**You don't need a Team Folder to make graphics.** It's only needed for Team templates, Team graphics and brands shared with the team (see [Brand setup and team sharing](brand-setup.md)).

**Frame rate**: new graphics start at the frame rate set in **Settings › Export** (30 fps to begin with). **Export settings…** (beside Export, under the preview) has 23.976, 24, 25, 29.97, 30, 50, 59.94 and 60; the fractional ones are written as the exact rates (24000/1001 and so on), so editors take them as 23.976 and don't retime them. With **DaVinci Resolve** or **Premiere Pro** ticked there, Frame rate and Size follow the open timeline or sequence. A graphic opened from the exports list keeps the frame rate it was made with.

**Size**: **4K** (3840 × 2160) or **1080p** (1920 × 1080), chosen in Export settings for each export; new exports start at the size set in **Settings › Export**. 4K is the same layout at twice the pixels: words, shapes, charts and maps are sharp, and pictures and slides use the resolution they have (a 1080p slide looks as it would scaled up in your editor). Backgrounds and logos are as sharp as the files the brand was given. 4K files have `_4K` in their name, take longer to export and are about three times the size. Save still uses the same size.

**Format**: **ProRes** or **MP4**, in Export settings:

| Format | What it makes | Best for |
| --- | --- | --- |
| **ProRes**, over footage | Apple ProRes 4444 with alpha, Rec.709 (`.mov`) | Lower thirds, side panels, pop-up boxes and any graphic over footage |
| **ProRes**, full screen | Apple ProRes 422 HQ, Rec.709 (`.mov`) | Full-screen slides, charts, quotes, timelines and title cards |
| **MP4** | H.264, Rec.709 (`.mp4`), no alpha | Review copies, web uploads, VLE embeds |
| **Save still** | A full-size PNG of the frame on the preview (see-through over footage) | Still lower thirds, thumbnails |

ProRes and PNG drop straight into DaVinci Resolve, Premiere Pro, Final Cut Pro or Avid.

**Text** uses the brand's fonts (**Settings › Brands**): a main font for nearly everything and a serif for a few places (the Solid block lower third). They can be fonts installed on the Mac or font files uploaded to the brand. **Font** on the Stage card picks another for one graphic, from the brand's defaults and favourites. Long text shrinks to fit, and "Text size" adjusts it by hand.

## Using it

**Sliders** have **−** and **+** either side for one step at a time (hold to keep going), and the value beside one can
be clicked and typed, in the units it shows (85 for 85%), landing on the nearest step.

**Your work is saved as you go.** When the app opens, the graphics you were working on
come back, including after an update or a crash, and a dot shows which tabs have work
in them. **Clear** clears the graphic you're on, and **Clear all** clears every one, ready
for another video (scripts' lists and exports stay). **Undo** and **Redo** in the
heading (⌘Z and ⇧⌘Z) step back through changes to any graphic, and show the one that
changed; in a text box, ⌘Z undoes your typing as usual. Undo lasts until the page
reloads, and doesn't touch exported files.

**Pictures** can be PNG, JPEG, WebP, HEIC, GIF, TIFF or BMP, dropped or chosen; the last
four come in converted to PNG. An animated GIF comes in as a still of its first frame, and
the app says so. Video and animations are better placed straight in Resolve.

**Icons and cut-outs** on the Side panel, Slides, Pictures, Carousel and a Chart
picture: pictures taken from a deck keep the deck's own file, wherever they go, so Office icons and clip art come in as SVG, sharp at any size (and
never marked Low res). Each picture is measured as it comes in, however it came. One that's
see-through round its shape (an icon or a cut-out) is drawn without the box shadow photos have.
One drawn in a single dark colour, like an Office icon, starts **White** (Black on White) with no
shadow, so it shows on the colours; other cut-outs keep their colours with a shadow round their
shape. On the picture's row, **Colour** is **Its own**, **White** (or **Black**) or **A colour**
(the swatches, More… or a hex code), and **Shadow round its shape** turns its shadow on or off.
**Size in its space** (any picture, photos too) makes it smaller than the space it's given,
from 20%: it stays in the middle of the side panel's spot and the slide area, sits on its
caption on Pictures, and shrinks the whole card on the Carousel. Fading between slides, the slide
before fades out under a see-through one, so it doesn't show through. A Chart picture has the
Colour choice; its size and shadow are its own **Size** and **Shadow behind the picture**, and a
dark icon starts without the shadow. The row's line says when a picture is In white, In one
colour, a Cut-out or smaller. Photos look as they always have. Older graphics' see-through
pictures are measured when they're opened, so a black icon turns white then.

**The page.** The heading has **Templates…**, **Save as template…** and **Recent
decks…** on the left, and the **brand** (when there are two or more), **Undo**, **Redo**, **Clear**, **Clear all**, **Show example**, **Exports**, **Settings** (⚙) and **Quit** on the
right, with messages between them. The graphics are in a row under it, grouped into
Words, Data, Pictures and Brand. The form is on the left, the same on every graphic. At the top,
always in view, the **Stage** card has the frame's settings: its heading names the colour and
the export format (ProRes 422 HQ, or 4444 with alpha over footage); then, in the same place on
every graphic, the **colours**, the **background**, the **length** in seconds, **Size and place**
**Text size** and **Font** (greyed where they don't apply, such as the background over footage); and under
them the graphic's own choices: its layout (Full screen, Side panel or Pop-up box, Over footage,
a panel's side), Sits, Goes or Place.
**The colour follows you:** the last colour you pick goes to every
graphic with nothing in it, so a side panel in one colour and then Full screen both come up in it,
and your Mac remembers it. A graphic with work in it keeps its own colour, so nothing you've made
is repainted; opening one (from Exports, Team graphics, a template or Resolve) keeps its colour
and makes it the one the others follow. **Clear** keeps it too. Its **Size and place** button (it
names what's set, such as "Width 36%") opens a drawer with the sizes, the edge over footage and
**Move and size…**; it opens by itself while you're placing. On a short window the card scrolls
with the rest, and so does a card made tall by its open drawer, so the tabs keep their room.
Under it, three tabs: **Content** (what it says and shows, with how each part looks beside it:
a bullet marker under the bullets, a table's rows under the table, a timeline's line and dots
folded at the bottom), **Timing** (Resolve markers, In + out, then when and how things come
in and the gaps between them) and **Extras**. Timing's tab shows the length. Your Mac remembers
which tab you leave open, for every graphic. Lists (slides, images, statements, stats, charts, points, eras, steps) fold
each item to one line, one open at a time: click it to edit it. Long runs of colours (Text,
Flowchart) fold to one line saying what's set. **Edit in Slide Rebuilder…** sits between the
Stage card and the tabs on the graphics that have it. The form scrolls on its own, and the preview fits
whatever room is left, so it and the **Export** bar under it are always in view. The bar has the file name, a line
saying where the export goes and how (the folder, format, size and frame rate, and **Resolve** or **Premiere** when it
goes there too; an amber **Markers, this export only** when Markers on the clip is on), **Export settings…**, **Save
still** and **Export**, which exports with the settings as they are. **Export settings…**, the line itself or
**Exports** in the heading opens the **Export** window: a still of the graphic fully in, the output settings (name,
folder, format, size, frame rate, and the file name it will have), Resolve and Premiere with each option written out,
and the exports list. Tick **Close after exporting** to have it close once an export is queued; **Esc** closes it. The Exports button shows progress
while something's exporting. **Large preview** hides the form and the row of
graphics. Behind a graphic over footage, the preview shows a **Checkerboard**, **Black** or a **Video frame** (a still from your footage), and **Safe areas** shows the action and title safe lines. **Keys**, as in Resolve: **Space** plays or pauses the preview, **←** and **→** step a frame
(with **Shift**, a second); not while you're typing in a box. The app's window opens the size of a 1080p screen, or the whole screen if
that's smaller, and remembers it if you resize it.

**Picture quality:** on Slides, the Carousel, Pictures and a Chart picture, each image's
thumbnail gets a badge when the export enlarges it enough to lose sharpness:
**Low res** (amber) past 1.25×, **Blurry** (red) past 2×. It allows for the crop
and the slow zoom (with start and end boxes, the smaller box); hover over it for the image's size and how much it's enlarged.
A bigger original (from the academic, or found online) fixes it.

The **timeline** under the preview has a row for each thing, named from your words: each
bullet, callout, table row or column, stat, chart, timeline point, highlight and note, and
the out animation. Slides and images share one row, one after another. The solid part of a bar
is that thing's own time, or it coming in; the faded part is it staying on screen. Yellow is
a callout, blue a heading, title or note, grey the out animation, and green the rest. Click
or drag anywhere on a row or the ruler to move the playhead. Anything that starts during the out
animation or after the end has its name in red, and a note under the timeline says what, so a
cut-off callout or bullet is easy to spot. **▾ Timeline** folds it to the ruler with a
tick for each thing, to make the preview larger; this Mac remembers.

**Drag a white marker** to change a start or an end: the other end stays where it is. **Drag the coloured bar** to
move the whole thing, keeping its length. Each thing has its own times, so moving one never changes when the
others happen, and it stops when it reaches the thing before or after it in its list (a stat, a table row, a bullet…).
A bullet or a stat stays until the out animation unless you drag its end back: it then fades out where it is, and
the others don't close up the gap. Drag an end marker back to the out animation and it stays again.

Each of these has its own row: bullets, a side panel's heading, a lower third's name, job title and organisation,
a quote's lines, **Attribution** and **Role**, stats, a table's rows or columns, charts and bars growing one by one,
timeline points, eras and events, pictures, titles and notes. So do **marked words**: on Text an
underline, highlight or bold has its own row, so it can wait for a moment on its own without moving the words.

Once something has been dragged, its time is its own and the sliders under Timing don't move it. **Clear times set on
the timeline** (under Timing) puts them all back, and Undo brings them back again. Changing how a graphic comes
in (Line by line to Word by word, say) clears them too, as does **Timings from Resolve…**.

Some rows work slightly differently, as their times depend on something else. On the slides row, a marker is the cut between two
slides (one gets longer as the other gets shorter), the last marker is the end of the last slide, and dragging
a slide moves it and everything after it. The carousel and a side panel's images work the same way. Dragging a later
Text statement moves that statement and those after it. The **out animation** drags the graphic's
length (except Slides and the carousel, whose length comes from their slides or images). A note says
what moved, and Undo puts it back.

**Too quick to read.** A yellow line under the timeline says when words aren't up long enough, such as a last bullet that comes in
just before the graphic goes, and about how many more seconds they need. It goes by about three words a second, one thing after
another. It's only a warning, and never stops an export. A chart's figures, a quote's source and web addresses don't count, nor do
words timed from what's said, while they stay up until they've been read out. It can't read words in pictures or in a Custom graphic.

**The side column.** Each list (slides, images, pictures, charts, stats, quotes, statements,
tables, timelines, points, eras, the Slide Rebuilder's steps) folds to a line, with its arrows
and × still to hand: click a line to open it, and one stays open at a time. The Stage card and
the tabs (Content, Timing, Extras) stay at the top as you scroll. Importing from a .pptx is the small button on the field's heading line, and **+ Images…**,
**+ From a deck…** and **+ Map…** are under a list of pictures. Click the **?** beside a heading for a note explaining it; click anywhere else (or Esc) to close it.

**⌖ (set from the preview)** sits by a slide's time, a timeline point's "Comes in after" and the side panel's first-bullet delay.
Pause the preview where that thing should happen and click it: the time is worked out
for you (a slide's time runs from its start to the playhead; a wait or delay moves the
thing to the playhead). The old value shows beside it for a few seconds, to type back
if you didn't want it. In a narrow
window everything stacks and the page scrolls.

1. Pick a graphic and fill in the content. Every graphic starts empty, with hints in
   the boxes and a note on the preview saying what to add (and what you can drop on the
   window), and can't be exported until something's in it. **Show example ▾** (in the
   heading, beside Clear; on Side panel, Pop-up box, Lower third, Stats, Quote, Text, Chart,
   Table, Timeline, Flowchart, Era timeline and Custom, greyed out on the rest) lists examples of what the graphic can do, each with a
   line saying what it shows: **The basics**, then things you may not know are there
   (several series on a chart, over footage, one after another, a year without its comma,
   extras…). Picking one fills the form with made-up content and the settings it shows
   off; **▾** beside **Clear example** picks another. **Clear example** puts back everything you had,
   settings too, and so does **Back to what you
   had** (in the middle of the heading) once you've changed the example. An untouched example can't be
   exported. For a side panel or pop-up box, **Import
   text from .pptx** lists the deck's slides; clicking one loads its text, which you
   can then edit. On a side panel the slide's first line (usually its title) becomes
   the heading and the rest the bullets.
   For a **side panel's images**, **+ From a deck…** under Images shows the deck's
   slides: pick whole slides, or a slide's **pictures** button takes its separate
   pictures out, cropped as they are on the slide (**Pictures from these slides…** does
   the same for all the slides you've clicked). Dropping a .pptx on the side panel
   opens its text; **Use this deck's images instead** switches to the images. Dropped
   images, Keynote and PDF files go straight to the images.
   For **Slides**, **+ From a deck…** (a .pptx, Keynote or PDF file) shows
   every slide as a thumbnail: click the ones you want and **Add**. They go in in deck
   order. Slides that build (bullets or pictures appearing on a click) are marked
   "3 builds", and the picker asks how to bring them in: **Reveals** (the finished
   slide with a reveal over each build, 1.5 s apart, ready to change in Callouts),
   **A slide per step**, or **Finished slide** (nothing hidden; add your own reveals).
   A slide where something disappears, or appears over what's already there, can't be
   done with reveals, and the picker asks which of the other two to use for it.
   Slides hidden in PowerPoint are left out, so the numbers in the picker run a step
   behind PowerPoint's after each one.
   Slides of text without builds (headings, bullets, paragraphs on a plain
   background) can come in **a piece at a time**: choose **Reveal the text** and
   the top line (usually the title) stays while each bullet or paragraph after it
   is revealed, 1.5 s apart. From a PowerPoint (.pptx), a slide with a title and
   pictures, charts or tables beside its text works too: the deck says where they are,
   so only the text in the slide's own text boxes is revealed and the pictures stay.
   Slides without a title (photos with captions, mostly), diagrams, or text on
   coloured cards are left as they are, as are Keynote and PDF decks with pictures. You can also add exported images with **+ Images…**. Drop files
   anywhere in the window: images and decks go to Slides, and a .pptx
   on the side panel or pop-up box imports its text.
   The new graphics import too: a quote takes the slide's text, and a last line
   starting with a dash becomes the attribution; stats take lines that start with a
   number ("18% less energy" becomes 18, %, "less energy"); Text takes the
   slide's lines. On a chart, dropping a .pptx lists its real charts; dropping an image,
   PDF or deck (with Picture chosen) uses it as the picture.
   **Recent decks…** (in the heading) lists the last eight decks imported on your Mac; opening one is
   the same as dropping it again, so there's no need to find it in Finder.
   **Suggestions:** whichever tab a .pptx goes to, the list that opens has a
   **Suggestions** button (hidden each time a deck's list opens, until you click it) listing, for each slide, graphics that might present it well, with the slide's
   own words in them (nothing is reworded). A real chart suggests a **Chart**; a real
   table a **Table**; three or more dates with their words a **Timeline**; a figure
   with a label (17,000 officially executed) **Stats**; words in quote marks, or a
   paragraph with a source under it, a **Quote**; a title and a few short lines a
   **Side panel**; one short statement on its own **Text**; and a **Full-screen
   slide** keeping its builds, with its text revealed, or with a slow zoom for photos;
   three or more separate pictures (not logos or backgrounds) a **Carousel** of them.
   Clicking one opens that graphic filled in (Slides opens the slide picker
   with that slide picked; a carousel opens the slide's pictures to tick). Card layouts and SmartArt are left to you.
   A slide saved as one big picture (charts and all) has nothing the app can read,
   so it gets no suggestions; type the numbers into a Chart, or use the picture on
   Slides or as a Chart picture.
   Each slide's row has a time box: type how long that slide stays up, or leave it
   empty to use **Default time per slide**. The times of extras on a slide are within that slide's
   own time.

   **Slow zoom** (Off, Zoom in, Zoom out) adds a gentle, steady zoom across each
   slide while it's up: about 1.2% a second, 12% at most. The slide's content moves
   inside its frame; the frame, background and logo stay still, and extras on the slide move
   with the content. To change it for one slide, click **Slow zoom…** on that slide's row
   (a slide with its own shows it on its row; × puts it back to the others'): **Same as other slides**,
   **Off**, **Zoom in**, **Zoom out** or **Start and end boxes**. It zooms towards
   (or away from) the centre; to aim it somewhere else, click the slide where it should head (with no
   zoom chosen, that click starts a zoom in towards it).
   Drag the marker to move it, or **Centre** to go back. The dialog plays that slide underneath.

   **Start and end boxes** (in that same drop-down, for one slide) work like Resolve's
   Dynamic Zoom: a **green box** for where the shot starts and a **red box** for where
   it ends, and the slide pans and zooms smoothly from one to the other across its
   time (easing in and out). Drag a box by its edge or its tag to move it, and its
   corner to resize it; boxes keep the slide's shape, so nothing stretches. It starts
   on the whole slide and ends on the middle half (or round the marked spot). **⇄ Reverse** swaps the boxes, so
   a zoom in becomes a zoom out. A **Zoom** extra still works on top of it. A small end
   box enlarges the picture a lot, so watch the quality badge.

   **Crop** on a slide's row trims it: drag the frame's edges or type how much to take
   off each side. The trimmed slide is re-fitted to the slide area (small images are
   enlarged to fill it, as uncropped ones are), and its extras
   stay on the same spots (anything in the trimmed-off part doesn't show). The row
   then says **Cropped**; **Reset** undoes it. The live preview needs Chrome to show
   crops (Safari shows the whole slide); exports are cropped either way.

   **Extras on a slide**: **Extras** on a slide's row opens the
   Extras tab with the preview paused on that slide, and anything added there is pinned
   to it: highlights, labels, spotlights, a **Zoom** (pushes in on an area, holds, pulls
   out) and **Reveal** (see What every graphic shares). They sit on the slide's picture,
   follow its crop and zoom, move with it when slides are reordered, and their times are
   from when the slide comes in; empty **Goes at** keeps one on until the slide changes.
   **Reveal the text** (in the Extras tab) adds a reveal for each bullet or paragraph
   after the top line of the slide on the preview, after its other extras, and lengthens
   the slide if needed. It reads the slide image, so it works on any text slide with a
   plain background; check it split the text the way you want, and remove or resize any
   that didn't. Reveals keep their area covered until they play.

   **Extras on a carousel:** the same, from **Extras** on an image's row (no Zoom: the
   carousel has its own slow zoom). Times are from when the image arrives in the centre;
   they sit on the picture, so they turn and zoom with it. If its extras need longer than
   the image's time, the image is held longer to fit them (its row says **held 4.7s**,
   say). Going back round to the first image, its extras don't play again.
2. Choose a colour and background (on the **Stage** card). **Preview backdrop › Video frame** lets you load a
   still from the footage to check placement, or **From Resolve** takes the frame under Resolve's playhead (put it on
   the shot the graphic goes over), as Resolve shows it but without the app's own graphics on it (they're switched
   off for the moment it's taken and straight back on; anything else, b-roll on V2 say, stays in). On a Callout it's
   the still it's drawn on too. Tick **Safe areas** to show action safe
   (93%) and title safe (90%) over the preview; they never go into the export.
3. Set the length (seconds, on the **Stage** card). Bullets are evenly spaced: set the gap with "Time between bullets",
   and freeze-frame in Resolve if you need a longer pause. Or time them to the video
   with **Timings from Resolve…** (see below).
4. In the **Export** bar under the preview, set a file name; the first time, open **Export settings…** to choose the
   project folder (**Choose…** opens a normal Finder dialog; **Recent folders** lists folders used before), the
   format, the frame rate and the size. Then click **Export**: the bar says where it'll go, and later exports use the
   same settings. **Save still** (in the Export bar, and in Export settings) saves the frame the preview is on as a full-size PNG in the same
   folder, named like the exports with its own versions (see-through where the
   graphic is an overlay): pause where it looks right first. It isn't added to the
   exports list; **Show in Finder** finds it.

Files are named `<Graphic>_<name>_v01.mov` (`<Graphic>_<name>_4K_v01.mov` at 4K). The version goes up automatically and an
existing file is never overwritten. Each graphic renders to a temp file first and is
copied into the folder only once it's complete, so a failed export never leaves a
half-written file. A missing or unmounted folder gives an error before rendering
starts. If two people export the same name to the same folder at the same moment, each
gets a version of their own.

**Exports** is one list of everything exported from this Mac, newest first: the newest
100, with **Show all** at the bottom when there are more. Queued exports run in the order
they were queued. Exports in progress show a
progress bar with **Cancel**, which stops it and saves nothing (it stays in the list as
cancelled, with **Retry**). Once it's being copied to the folder, it finishes. **Open** reloads a graphic exactly as it was, ready to
tweak and export as a new version, and **Show in Finder** finds the file. A failed
export shows why, with **Retry** (same settings, same folder: useful once the drive is
mounted) and **Open**. Failed exports are forgotten when the app restarts.

**×** removes one item and **Clear list** empties the list. Neither deletes any
exported files: deletes on the shared drive are immediate and can't be undone, so the
app never touches them.

**Exports on this Mac since…** (folded, at the foot of the list) counts the exports of each
graphic and when it was last used, kept when the list is cleared (in `usage.json` in the
app's data folder). It stays on this Mac: nothing is sent anywhere. It's there so no graphic
is taken out of the app without knowing whether it's used.

**Esc** closes a dialog, as clicking outside it does. In a small window the preview keeps a
usable size and the column under it scrolls.

### Maps

Anywhere you can add a picture, you can add a map instead: **+ Map…** on
Slides, the side panel, carousel and Pictures, and **Use a map…** on a Chart's
Picture panel. Nothing to find or download: the shapes come with the app, so maps stay
sharp at any size and work offline. In a slot's list, **Edit map** takes the place of
Crop; move and remove it like a picture.

**Trim** under the map drags its edges in, for the whole sequence: what's left stays where
it was in the map, and the map refits its space. **Extras** work on maps on full-screen
slides and carousels as they do on pictures (carousels don't have Zoom, as with pictures),
apart from reveals. An extra stays on its spot in the frame, not on a place, so time
it for when the camera is still; pins stay on a place. Spotlight and Zoom stop at the map's
edges, so they look best on a map on a card.

- **Views** are what the camera shows. Pick the World, a preset (Europe, UK,
  Africa…), or search for a country, region or town to frame it. Scroll on the map to zoom
  and drag to move the view on screen, or use the arrows and + and −; **Reset** goes back
  to how it was framed. Add another view and the camera zooms or moves to it: World, then Europe,
  a country, a region and a town.
- **Highlights** colour areas in, each with its own time. Search for countries, the UK's
  nations, regions (Galicia), provinces and council areas, or a whole continent.
  They can come in together or country by country, with a white outline, hatched, and can
  fade out at a time you choose.
- **Everything else** is Shown, Dimmed or Hidden, so "just these three countries" and
  "these three in context" are the same map.
- **Pins and labels** look and come in just as callout labels do, with the same styles and
  line ends, and a new one copies the one before. They sit on real places, so they stay put
  through a zoom. Search towns and
  cities, or **Add a pin by clicking the map**: scroll and drag to get
  close, click the exact spot, and the view goes back as it was. **Look closer** does the
  same at any time. Drag a pin's dot to move the place, and its words to move just them.
  **Zoom to this pin** adds a view of it to the end.
- **Routes**: a plane, ship, train or car (or a dot, an arrow head, or just the line) travelling
  from one place to another, staying on its places through a zoom as pins do. **Add a route**, then
  find **From** and **To** by search (towns, cities, countries) or **Pick on the map** (named after
  the nearest town when one's close); **Start from the last one's end** makes the next leg of a
  journey. **Path**: **Curved** (bows north; **Bend** changes how much, or bows it south),
  **Straight**, or **Great circle** (the real shortest path, for long flights; on a world map one
  across the Pacific leaves one side and comes in at the other). **Line**: solid, dashed, dotted or
  none, drawn behind it as it goes, and it can stay or fade when it arrives; the traveller fades
  on arrival unless it **Stays at the end**. The line and the traveller each have their colour
  (any colour), with thickness and size. It sets off and arrives at the times on its bar, eased
  unless it's set to one speed, and can fade out. **Pin both ends** adds a pin with its name at
  each end, timed to it. A new route looks like the one before.
- **Borders** are the UK's view by default, with Kosovo as its own country. For a course
  about a disputed border, about 30 other countries' views are in the list. The shapes are
  for illustration: they get rough very close in, so check with the lecturer.
- **Look**: shape (Wide, 4:3, Square, Tall). **On the background** either blends the map in
  with soft edges, or sits it on a **card with a shadow**, like a picture, in any colour.
  **Land colour** and **Land strength** (how solid it is) and **Country borders** (colour
  and thickness; Automatic picks one that shows up on the land) can each be anything.

**Timing** is on the bars under the map, one row per thing: drag a marker to change a start or
an end, or inside a bar to move the whole thing, and the map shows that moment. On a view, the left
marker is when it sets off and the right when it arrives. On a highlight, they're when it starts to
come in and when it's fully in, and a yellow marker is when it fades out. The sections in the side
column and each highlight fold too.
Times can also be typed, and they run from when the map appears. The slide or graphic gets longer
if the map needs it (it never gets shorter); check it when you've got other things timed
to it.

### Adding exports to DaVinci Resolve

The Resolve features need **DaVinci Resolve Studio** on the same Mac, and are on when **Settings › Integrations** has **DaVinci Resolve** ticked (it starts on Auto: shown when Resolve is found). If you edit in Premiere Pro, Final Cut Pro or Avid, untick it and the Resolve buttons go: exports still drop straight into your editor (for Premiere, tick **Adobe Premiere Pro** too: see Timings from Premiere).

In **Export settings…**, tick **DaVinci Resolve** and the finished file goes into the
media pool folder that's selected in Resolve **when you click Export** (if you click
into another folder or project while it renders, it still goes where you were). The
file is always saved to the export folder first; Resolve links to it there. Your Mac
remembers whether the box is ticked. While it's ticked, **Frame rate** and **Size** follow the timeline open in
Resolve (a 1080 timeline at 25 fps gets a 1080p, 25 fps graphic).

**Add to Resolve** on any finished export in the Exports list adds it to the folder
selected in Resolve now: for older exports, or one that couldn't be added. Each export
says where it went ("Added to Resolve › Graphics (Project name)") or why it wasn't. The app's clips are coloured
**Teal**, in the media pool and on the timeline, so they're easy to find.

**On the timeline** (under DaVinci Resolve in Export settings, once that's ticked; your Mac remembers it) also
puts it on the timeline open in Resolve when you click Export: where its markers said it
starts, if you timed it with **Timings from Resolve…** on that timeline, or
otherwise at Resolve's playhead. It goes on the lowest track from V2 up that's free for its
whole length (not locked or switched off), or on a new track named **Graphics** if none is,
and Resolve's playhead is put back where it was. Export settings says where it'll go
("on Timeline 1 at 01:00:12:05 (where its markers start)"), and warns if the timeline's frame
rate isn't the graphic's. If a different timeline is open by the time it's finished, it goes
into the media pool only, and the Exports list says why. The list says where each one went
("On Timeline 1, V2, at 01:00:12:05"); its **Add to Resolve** puts it on the timeline too
while the box is ticked.

**Replace earlier versions** (beside them, ticked to start with; your Mac remembers it): when
you export a new version of something already in the project (the same file name with a
lower `_v` number, in the same folder), the new one takes its place in the media pool, so it
changes everywhere it's used, on every timeline, and isn't added again. With **On the timeline**
ticked, it still goes on the open timeline if that timeline doesn't use it yet (the earlier
version was only in the media pool, say). A clip that ran to the end of the old version is made the new one's length, but never
past the start of the next clip on its track (the Exports list warns if one had to stop
short); one you'd trimmed keeps its trim, unless the new version ends sooner. The old file
stays on disk: nothing is deleted. Untick it to add a new version beside the old one instead.

**A new graphic, or a new version?** The first export of a graphic is just **Export**. After that there are two
buttons:

- **Replace “name”** exports a new version of the same graphic, which takes the last one's place in Resolve. (With
  Replace earlier versions off, or not adding to Resolve, it says **New version of “name”**.)
- **Export as new** exports it as a graphic of its own. Nothing is replaced, and it goes at the playhead, unless you've
  timed it again since the last export.

The highlighted one is the likelier: **Export as new** as you work, **Replace** for a graphic you've opened from Resolve,
the Exports list or Team graphics. The Export window has the same two buttons.

Loading another slide's words, a chart, a table or a slide to rebuild over a graphic you've exported starts a new graphic
by itself, with a new name, and so does adding pictures once the old ones are removed. If you meant to correct the last
one, click **Replace “name” instead** under the bar (its timings come back too), or Undo. Whether or not the last one was
exported, what you load starts with the default timings and length; the look, and the gap between bullets, stay. Adding to what's there (another slide, one more
picture, a second chart) is still the same graphic.

**Markers on the clip** (beside them; off to start with, and off again after each export): puts a Lavender marker on
the clip for each moment in the graphic (each bullet, slide, step, callout, extra and its way out, named as on the
timeline under the preview), so the playhead and other clips snap to them as you cut. They're on the clip in the media
pool too, so another use of it dragged from there has them. A trim leaves each on its moment. A new version of a clip
that has them (with Replace earlier versions, or Replace this clip) gets its own moments in their place, as the times
may have changed; markers of your own on the clip are left alone. The Exports list says when they went on.

**Slide the footage** (beside them, for anything on a side panel: the Side panel, and a Quote, Stats, Chart, Table,
Timeline, Flowchart or Slide Rebuilder on its side-panel layout; ticked to start with): as the panel slides in, the
footage under it moves over by half the panel's width, so the subject sits in the middle of what's left, and slides back
as the panel goes, on the same curve as the panel, frame for frame. It's done as you'd do it by hand, without cutting
anything: a copy of just the covered part of the footage goes on a free track between the footage and the panel, with
the footage's grade copied onto it and a Fusion move, and a **Footage slide** marker saying what it is. Delete the copy to
undo it. With **On the timeline**, the app puts the copy above the footage and the panel above the copy (adding a track
if it has to). A new version of the panel remakes the slide under it, so a new length or side follows. It isn't slid if
the footage under it changes before the panel ends (a cut), or if there's no free track between them; the Exports list
says why. **From Resolve** on the preview switches the copy off too, so the backdrop is the shot as it was.

It needs **DaVinci Resolve Studio**, open with a project, and **Preferences › System ›
General › External scripting using: Local** (the default). With the box ticked, the line
under it says where the export will go, or what's wrong if it can't add, e.g. "Resolve isn't
open". Unticked, the line isn't shown; if the box is greyed out, its tooltip says why. The app checks when the
page opens, when you come back to its window, before exporting, and on **Check
again**; it doesn't keep checking in the background.

### Editing a graphic from Resolve

**Workspace › Scripts › Edit in Motion Graphics Maker** in Resolve opens the graphic a clip was made from. Select its
clip on the timeline (or just put the playhead over it), choose it, and the app comes to the front with that graphic open,
as **Open** in the Exports list opens it (Undo brings back what was there). Change it and export: with **Replace earlier
versions** ticked, the new version takes the old one's place wherever it's used, so a fix is select, edit, export. It
looks at the selected clips first, then those under the playhead from the top track down, then any selected in the
media pool, and opens the first the app made on this Mac. It works after the graphic has left the Exports list (this
Mac keeps a copy of every export's settings for a year, and the pictures they use). A graphic made on another Mac opens
too, from Team graphics (below), if it was made since sharing began and the Team Folder is available. The app puts it, and **Motion Graphics Maker** (which just opens the app), in Resolve's Scripts menu each time it opens
(unless Resolve is off in **Settings › Integrations**, or the app is still running from its disk image), pointing at
wherever the app is, so Resolve needs restarting once after installing, moving or updating it; give it a key in **DaVinci Resolve › Keyboard Customization**.

### Graphics made on other Macs

With a **Team Folder** set (**Settings › Team Folder**), every export is shared with the team: its settings and pictures are copied to the Team Folder's `graphics` folder (straight away, or the next
time the folder is available), and the exported file carries a note of which graphic it is. So a clip a teammate made opens
here, by **Edit in Motion Graphics Maker** in Resolve or **Edit** in the timeline check, with its pictures: the app says
whose it is. Exporting it makes a new version of it, so with **Replace earlier versions** on it takes the old clip's
place, as if they'd exported it; their files and Exports list are left as they were. To use it as a starting point
instead, choose **Export as new** in the Export bar (under the preview): it becomes a graphic of its own, so
its exports replace nothing of theirs. It's found by the file itself
(wherever it's been copied to) or, when the file isn't there (saved on their own Mac), by where it was saved. Graphics
exported before sharing began open only on the Mac that made them.

**Team graphics…** (at the top) lists everyone's graphics, each as its newest export, newest first, with who made it,
when, and how many versions there are. **Find** narrows it by name, person or type; **Open** opens one to carry on or to
start from. Whoever made a graphic (or a Mac with `"admin": true` in its settings, as for Team templates) can **Hide**
it from the list: nothing is deleted, and its clips still open from Resolve. In the dev copy, **Clear shared test
graphics** empties its own shared folder (the real Team Folder is never touched).

### Checking the timeline

**Review sheet…**, in the Timeline check and in **Script…**, makes a PDF to send to whoever checks the names, spellings and facts.
Each graphic has a picture with everything in, its time in the video, its words as text, and a box for corrections. Slides, a carousel's
images and quotes that take turns get a picture each. It's saved in your export folder as `Review_…_v01.pdf`, and the next one is `_v02`.
- From the timeline it has every graphic on it that the app knows, however it was made. One used twice is there once, with both times. Clips that are switched off aren't in it.
- From **Script…** it has the graphics you've opened, exported or not. The app says how many aren't in it. Without Resolve there are no times.
- Graphics that go over footage are shown on grey. A Custom graphic's words are only in its pictures.

**On-screen text…**, in the Timeline check, makes a text file of what the graphics say and when, to go beside the finished video for
students who can't see them. Make it once the edit is final, as the times come from the timeline open in Resolve, counted from its start.
- What the app can't read is listed for you to fill in: pictures, slides used as pictures, maps, Custom graphics, and graphics it doesn't have. **Jump to it** shows each one in Resolve.
- Where the deck had alt text, or the slide's own words were read, they're offered. Check them before using them: alt text is often a web page's title.
- Tick **Nothing to say** for a picture that's only decoration. Anything left empty is marked in the file as not described.
- The file is shown beside as you go. It's saved as `OnScreenText_…_v01.txt`, and the next one is `_v02`. What you've typed is kept on this Mac for next time.
- Only graphics made in this app are in it, and clips that are switched off aren't. It helps with accessibility, but doesn't meet any rules by itself.

**Timeline check…**, at the top of the Exports list, lists the app's graphics on the timeline open in Resolve, in time
order, with their timecode and track, and says what to look at on each:

- **A newer version isn't on this timeline**: a later version of the same graphic is in its folder, or was exported
  into another folder (another graphic that happens to share its name doesn't count). **Replace this clip** swaps it in,
  as Replace earlier versions would have: in Resolve that's wherever the clip is used in the project, and no files are
  deleted. It's for a graphic saved in the wrong place (on someone's own Mac, say) and exported again into the project
  folder.
- **The file isn't there**: moved, renamed, or on a drive that isn't mounted.
- **Another frame rate or size** than the timeline's (Resolve retimes or scales it).
- **A side panel with no footage sliding under it.**
- **Switched off** on the timeline, or on a track that is.
- **Someone else's graphic**: Edit opens it from the shared graphics (above).
- **Not made on this Mac or shared** (exported before sharing began): fine to keep, but Edit can't open it here. Its
  type and name come from its file name, and a later file with its name is only a maybe, as it could be someone else's
  graphic that shares the name.

**Jump** puts Resolve's playhead on it; **Edit** opens it in the app, as Edit in Motion Graphics Maker does. **Add
markers** puts the graphic's moments on the clip as Markers on the clip does (**Markers again** if it has them, to put
them where the graphic has them now), and **Remove markers** takes the app's off, leaving any of your own; both work on
a teammate's clip too, and on anything but very old exports (which don't know their moments). Otherwise it
only reads the timeline (apart from moving the playhead); **Read again** after changing something in Resolve.

### Timings from Resolve markers

(The button is **Timings from Resolve…**. **Time from what's said…**, beside it, needs no markers: see Timings from what's said, after these.)

To time a graphic to what's said in the video:

1. In Resolve, play the clip and press **M** each time something should happen.
2. Put Resolve's playhead where the graphic will start.
3. In the app, under **Timing**, click **Timings from Resolve…**. It lists the
   markers after the playhead next to what they'll go to, in order, and where each
   thing will land. Use **All markers** or just one colour, if you've used others for
   something else. A slide show or carousel starts with its first slide or image
   already there, so that takes no marker: the list shows it first, as "there from the
   start". Markers it has no use for are named, with how many it takes.
4. On Slides or a carousel, tick **The first marker is where the graphic
   starts** to mark the start as well: the playhead then only needs to be before the
   markers, times are from the first one, and the clip goes on that marker in the edit.
5. Tick **The last marker is where the graphic ends** to end it on the last marker, with its
   out animation finished by then. The dialog says if that's too soon after the last thing
   to come in. Otherwise the graphic gets longer if the last thing would be cut off.
   (Before 4.5 the out animation started there. Graphics already timed keep their lengths.)
6. Click **Use markers**, then fine-tune by dragging the markers under the preview.
7. The app then offers to remove the markers it used from the Resolve timeline, or
   keep them.

What the markers go to:

| Graphic | Markers |
|---|---|
| Side panel | Each bullet or line of text, then each image. Or mark the images in a second colour and choose it under **Images**, so they can fall anywhere among the text. Captions come in with their image. Bullets get their own times (a box, ⌖ and a marker each); ones without a marker follow on with the even gap. **Back to even spacing** goes back. |
| Slides | Each slide change (slide 2 on). Mark **extras on slides** in a second colour and choose it under **Extras on slides**: each goes to the extra on the slide it falls in, in the order they come in there. |
| Timeline | Each point, then the note (with one timeline), then the second timeline's first point. |
| Era timeline | Each era and each of its events, in the order they come in. |
| Carousel | Each image arriving in the centre, from the second (the first is there from the start). Going back round to the first, the last marker can't be where it ends. Mark **extras on images** in a second colour and choose it under **Extras on images**, as on Slides. |
| Stats | Each stat. |
| Pop-up box | The heading (when the text appears), then each line. |
| Table | Each row, or each column (the headings first, if they come first), or the whole table when it comes in all at once. Then where the second table starts. Changing how it comes in clears the times. |
| Chart | Each bar, when bars grow one by one; otherwise when the chart grows (or the stat or picture comes in), in the first chart. Then when each other chart's bars start growing (or its stat or picture comes in); with charts one after another, that's also when the chart before it goes. |
| Quote | When the quote starts, then the attribution, then when each other quote starts. The attribution's delay is shared by every quote. |
| Text | When it starts (the frame opens, or the line draws), then when each other statement comes in. |
| Callout | When each callout (extra) comes in, in order. It keeps its length. |
| Extras, on any graphic | When each extra on the frame comes in, in order, each keeping its length. On a graphic with markers of its own, mark the extras in a colour of their own and choose it under **Extras**; on one with nothing else to time (a lower third, a logo), they take all the markers. The button is also in the **Extras** tab. |

Stats, pop-up box lines, table rows and columns, chart bars and the start of a quote
or text then have **times of their own**, listed under **Timing** with a box
and ⌖ each; their markers under the preview drag them. Ones without a marker follow
on with the time between. **Back to even spacing** (or **Start when it's in**) goes
back.

Something added with **Add another** (a second table, timeline or chart, more quotes or
statements) that gets a marker **starts at that time**, whatever happens before it: its
form says so instead of its wait, with **Use a wait instead** to go back. Dragging it on
the timeline moves that time.

Something can't come in before what's ahead of it allows (an era's first marker, say,
or a carousel image held longer for its callouts); the list then shows the marker's
time and where it'll be.

It needs the same Resolve set-up as adding exports (Studio, External scripting: Local).
If Resolve doesn't answer just after it's been opened, press play in Resolve for a
moment and try again: it can stay quiet until the timeline is used.

### Adding exports to Premiere Pro

With **Adobe Premiere Pro** ticked in **Settings › Integrations**, exports can go straight into the project open in
Premiere, with nothing to do there. It works through a small panel inside Premiere: click **Install the Premiere
panel** under the tick box: a running Premiere picks it up within a few seconds (if Settings doesn't say Connected,
quit and reopen Premiere). It needs
Premiere Pro 2026 (version 26.0) or later. The panel runs in the background whenever Premiere is open; it needn't be
shown (**Window › UXP Plugins › Motion Graphics Maker** shows it: whether it's connected, the open sequence and the
last few graphics it added). Settings says whether it's connected; after an update of this app that changes the panel,
it and the Export bar say it's **out of date**: install it again. **Remove the Premiere panel**
takes it out again (it goes when Premiere next opens).

In **Export settings…**, tick **Premiere Pro**: the export goes into a **Motion Graphics Maker** bin in the open project.
With **On the sequence** too (on to start), it also goes on the open sequence, on the lowest video track from V2 up
that's free for its whole length, so nothing is covered or moved: at its start if it was timed from that
sequence's markers (see Timings from Premiere), otherwise at the playhead. Export settings says
where. While Add to Premiere is ticked, **Size** and **Frame rate** follow the sequence (1080p and 23.976 fps for a 1080,
23.976 sequence), and a graphic that isn't the sequence's size is scaled to fit it.
With no project open in Premiere, Export says so. The exports list says where each one went, or why it didn't.

If Premiere isn't open (or the panel isn't installed), Export says so rather than exporting without it; untick Add to
Premiere to export anyway. A graphic Premiere hasn't taken within two minutes is left out, so it never lands on
whatever sequence is open later. Overlays need ProRes: an MP4 has no see-through.

### Timings from Premiere

The Premiere options are on when **Settings › Integrations** has **Adobe Premiere Pro** ticked (it starts unticked).
Resolve and Premiere can both be ticked; each has its own button under **Timing**. **Timings from Premiere…** has two
sources:

**Markers** (needs the panel, as Add to Premiere does): in Premiere, play the sequence and press **M** where each
thing should appear (the dialog says what), put the playhead where the graphic starts, then click **Timings from
Premiere…**: it reads the open sequence's markers from the playhead on, as Timings from Resolve does, colours and all,
so each list can take its own colour. **The first marker is where the graphic starts** and **The last marker is where
the graphic ends** work as for Resolve. Add to Premiere then puts the graphic where it starts on that sequence, and the dialog
offers to remove the markers it used.

**Markers file** (needs nothing installed): **File › Export › Markers…** as a CSV in Premiere, then drop the file on
the dialog (or click to choose it). The first marker is where the graphic starts and the rest are timed from it;
**The graphic starts at** picks a later one, for a sequence with markers for several graphics. **Sequence frame rate**
starts at the sequence's when the panel is connected and the file is named after the open sequence (as Premiere names
it), otherwise a guess from the file; set it to the sequence's if the times look slightly off. The file has no colours,
so every marker is one kind. With the panel installed, Add to Premiere puts the graphic on the start marker while that
sequence is open.

### Dragging a graphic's timing in Resolve

A graphic that's already timed can have its timing put on Resolve's timeline, to see it against the video and drag what's off.

1. Under **Timing**, **Timings from Resolve…** › **Put its markers in Resolve**. Its start, each thing that comes in and its end go on the open
   timeline as Mint markers, named after what they're for. A graphic with no place on that timeline yet starts at the playhead.
2. In Resolve, drag the ones you want to change. If you edit the video, markers that ripple with it bring the graphic along.
3. Back in the app, **Use where they are now**. Only what you moved changes, and the app takes its markers away. **Take them away** does that without changing anything.

In **Script…**, **Put their markers in Resolve** does this for every ticked graphic that has a place on the timeline, and a cue's **⋯** menu does it for one.

- Your own markers are never moved, removed or read as the graphic's. A marker that would land on or next to one of yours goes a frame or two
  along, and still stands for its own time.
- Resolve deletes a marker when another is dragged onto it. The app says which one has gone, and that part keeps its time.
- If you change what's in a graphic after its markers went in, put them in again.
- From the list, a quote, timeline, flowchart, eras or chart gets markers for only its start and end. Open it for the rest.
- In Premiere, use your own markers with **Timings from Premiere…**.

### Timings from what's said

**Time from what's said…** (beside **Timings from Resolve…**, or **What's said** at the top of its dialog) times things to the words in the video.
The clip's transcribed for you if it hasn't been (see **Transcribing** below). Put the
playhead near the words and choose it: each bullet, line, statement, quote, stat or row is timed to where its words
are said after the one before. One that's read out starts on its first word, even if a word or two was misheard. Otherwise
it's matched on its main words (not "the", "and"…), in order, allowing for other
endings ("conduct", "conducting"), so a bullet needn't quote the speaker. A bullet written as a term and what it means
("The mystical – ways of knowing", with a dash) is found where the term is said. On the Slide Rebuilder, each step is
found by the words it brings in; a step that brings in a picture keeps its own time after the one before. The list shows the words each was found at;
one that isn't found follows on after the one before, and ones after the last that's found (images on a side panel,
say) keep their own timing. **Use these times** gives them times of their own, as markers do: fine-tune by dragging
them under the preview. It reads every transcribed clip on the timeline (not the app's own).

**The transcript** is above the list, with the words found for each thing marked (the brightest are the chosen line's).

- **If a time is wrong, or something wasn't heard,** click it in the list, then click its first word in the transcript, or drag across all
  its words. The things before and after it are then found on either side.
- It looks from the start of the sentence at the playhead (the orange line). If some of it isn't said after that, it tries up to a minute
  further back. To choose where it looks from, click **Look from another word…**, then the word. **Earlier** and **Later** show more of the
  transcript, and **Find them again** undoes your choices.
- **To find a word anywhere on the timeline,** type it (or a few in a row) in the box above the transcript. Return goes to the next place
  it's said. **Choose it** uses that one for whatever you're choosing: a thing in the list, the start, the end, or where to look from.
- **To set where the graphic starts or ends,** click **Starts** or **Ends** in the list, then the word. It starts on the first word you
  choose. It stays up for the last one, and starts to go once that's been said. Each thing in it still comes in where its words are said.
  **Undo** beside either lets the app choose again. If you choose only a start or an end, and nothing in the list is found, the times
  its things have stay as they are.
- **Pictures, a carousel and callouts** have no words to listen for: click each one, then the word it comes in on. A carousel that goes back round to
  its first image can't be given an end.
- **What's read out stays on screen until it has been.** **Stays after it's been read** sets how much longer. Text and quotes also get
  shorter to match; other graphics only get longer.

**Slides** is timed the same way, each slide changing where the lecturer starts talking about it. It's
matched on the slide's own words, which slides keep when they're picked from a **.pptx** (not a Keynote or PDF deck, or
slides dropped in as pictures). Words on most of the slides, such as a running header or the course name, are left
out, as they don't say which slide it is. The list names each slide by its first line. A slide with no words (a
picture) keeps its own time after the one before. Slides added in much older versions have no words: add them from the deck again.

A slide's **text reveals** are timed the same way, each line coming in where it's said, so one slide with its lines
revealed works too. The reveals, top to bottom, are taken to be the slide's paragraphs (after the title); when the
numbers don't match, the reveals keep their own times. The last slide stays on until three seconds after its last
reveal (or for the usual slide time, if that's longer).

Wherever the playhead is, a graphic timed from what's said starts **a second before the first thing found** (unless you choose its word), and
**On the timeline** puts it there: the playhead only needs to be near the words. **Use these times** moves Resolve's
playhead to where it starts, so you can see where it'll go. With **Replace earlier versions** on, a new version timed
to a new start moves there: the earlier clip comes off that timeline (its file stays) and the new one goes on at the
new start. Used more than once on that timeline, it's replaced where it is.

Only the same graphic's earlier versions are replaced. Each graphic is its own from its first export until a new slide,
chart or table is loaded in its place, **Export as new**, **Clear**, a new type or a template (see **A new graphic, or a
new version?** under Exporting), so the clips add up on the timeline even though the files share a name. Exports from much older versions don't know which graphic
they were, so they still count as earlier versions of anything with their name.

**Transcribing.** On macOS 26 or later, clips that haven't been transcribed are done on your Mac when you open the
dialog, here and in the **From what's said…** dialogs of Text and Lower third. It takes seconds: about 7 for a
12-minute clip in our tests. It uses the speech recognition built into macOS, and nothing is sent anywhere. The words
are saved on the clip in Resolve as its transcript, so it's only done once and Resolve can use them too. You can close
the dialog and it carries on.

- A clip that already has a transcript keeps it, whether you or Resolve made it.
- Only clips whose own sound is on the timeline are done by themselves, so b-roll with its sound removed is left alone.
  If one of those is at the playhead, there's a button to transcribe it. If you use sound recorded separately, that's
  the button to press, as long as the camera recorded the speaker too.
- It hears every sound channel in the file, so it doesn't matter which one the microphone was recorded on.
- It listens in your Mac's language. If your Mac doesn't have that language's speech recognition yet, the dialog offers
  to download it from Apple, once.
- On an older macOS, or for a file macOS can't read (some camera formats), **Transcribe in Resolve** has Resolve do it
  (as **Clip › Audio Transcription › Transcribe**), and reads the words in once it's finished.

### Graphics from a script

**Script…** (at the top) works from a lecture's script, for a whole video or several.

1. Drop in the script (`.docx`), choose it, or paste its words. The app finds what it asks to have on screen: `[Slide 1]`,
   a line that says `Slide 1`, `[Display: "a quotation" – its source]`, `[Show this list]` and the like.
2. Choose the video, if the script covers several. If it's split in the wrong place, use **New video from here** (in the **⋯** menu beside a cue) or, on a video's first cue, **Join to the video before** (same menu).
3. **Choose its deck…** for the slides. A deck is used for the next video too if the slide numbers carry on.
   No deck? Pictures and clips in the script's folder are found too (see **Pictures and clips beside the script**, below).
4. With some of the video on Resolve's timeline, each graphic gets the time its words are said. The cut can be rough: parts can be
   missing, and where a line was said more than once, the last full take is used. **Read the timeline again** after more cutting.
5. Put the playhead where you're working. When you open **Script…** again, the graphic that belongs there is marked. Click a row to mark another. **Open** fills it in, times its
   lines to what's said, and sets its place, so **On the timeline** puts it there. It goes just after its words have been read out. If they aren't read out, it
   goes once there's been time to read them, at the end of a sentence; a picture by itself, after 5 to 10 seconds. The next graphic coming in can cut any of them short.
   It's a starting point: check it and change it. Once it's open, only you change its times.
   **Full screen: the slide's picture, a line at a time** covers each line or point until it's said. The title stays, and so does a label under it ("Article 9").
   A line that isn't said comes in just after the one before. If the lines can't be told apart (words on cards, or over a picture), the slide comes in whole and the app says so.
6. **Back to list** (under the Stage card), then **Open** the next. Each keeps its changes, timings and place: open it again and it's as you left it.
   **Review sheet…** makes a PDF of them first, to send to the academic to check.
7. **Export all ready** sends every one you've opened to the export queue, with the settings in **Export settings…**. Or export each as you go.

The **⋯** beside each cue has what you'll only need now and then: timing it from the words on its other side, joining, starting again and
leaving it out. **Deck**, **Files** and **Background**, at the top, are for the whole video. Hover over a cue to read all of it.

The list says where each graphic is up to: **Ready** (you've opened it), **Exporting**, **Exported**, **Changed since its export** or
**Its export failed**. It also says from when to when it's on screen. If you choose another way to make one, open it: until then it isn't
exported with the rest.

- **Export all ready** leaves out what's exported and unchanged. Untick one to leave it out as well. A changed one goes out as a new version,
  and one that fails doesn't stop the rest. With **On the timeline** on, only graphics with a place on the open timeline go there. The others
  go to the media pool, and the list says how many.
- **If the cut moves**, graphics whose words are now somewhere else say so. **Move it with them** moves its place by the same amount, keeping its
  timings. For one that's exported, check whether its clip moved with the cut before exporting it again.
- **Start again** makes a graphic from the script again, without your changes. **Start again…**, at the top, does that for the whole
  video. Your other videos, the deck and exported files stay, and **Undo starting again** brings your graphics back until you close the list.
  With **Replace earlier versions** on, exporting them again replaces the clips from before, unless one is now a different kind of graphic.
- **Leave out** takes a graphic off the list, such as one you've put in with another. **Left out**, under the list, has it to **Put back**.
  If it's been exported, delete its clip from the timeline yourself.
- If you export a graphic, then make it another way and export that, delete the first one's clip from the timeline yourself.

- The list beside each cue is what it can be made as. For a slide with several pictures that includes just the pictures, without the slide
  round them: **one at a time**, **side by side** (up to four), a **grid** (up to nine) or a **carousel**.
- **Words beside a picture:** a line such as `[Display the below quotations next to the image on slide 4]` makes the next quotation
  open with that slide's picture on the left. For the ones after it, or any other words, choose
  **Beside slide 4's picture** from the list: it's there for the slides asked for just before and after them. It's timed to the words
  and opens in the Slide Rebuilder, so you can move and size either part.
- **Several slides as one graphic:** **Join with the one above**, in a cue's **⋯** menu, puts a slide in with the slide listed before it, and you can join more to
  those. They can be their pictures **one at a time**, **side by side**, a **grid** or a **carousel**, or the whole slides one after
  another. Each picture comes in when its slide does in the script, so one can stay up a while if the next is much later. Slides asked
  for all together share the time. It's greyed out, with the reason, on a cue that can't join the one above. **Separate them** makes them graphics of their own again, as they were.
- **Background** sets the colour and background of all the script's graphics, apart from any you've given their own. Until you
  choose, they take the last graphic's. You can still change one by itself on its Stage card. A few short points start as a side panel; longer slides, and ones with a picture,
  start full screen.
- Once it's open, **Made as** (under the Stage card) makes it again another way, at the same place: a side panel into a full-screen slide, say, or
  back. Each is made from the script and deck, so changes don't carry from one kind to another, but the ones you made are there if you
  change back. After you open another cue or reload the app, **Made as** works as it does for any other graphic (below).
- A cue can go with the words after it or before it. A slide with a quotation that's read out just before its cue
  comes in as it's read. If it's the wrong side, choose **Time it from the words before it** (or **after it**) from its **⋯** menu.
- **Pictures and clips beside the script.** Choose the script with **Choose a script…** and the app looks in its folder, and in folders
  inside it. If you drop or paste a script, drop its pictures in with it, or use **Choose pictures…** to show it the folder. It matches them by number
  first (`[SHOW IMAGE 6.1.1]` finds `6.1.1.jpg`, `Image 6.1.1.png` or `Fig 6-1-1.jpg`), then by name (`[Show an image of the harbour]` finds
  `harbour view.jpg`), and shows the one it found: click it to use another. If two fit, or none, it doesn't guess: choose from the list on the cue. With no deck, `[Slide 3]` finds `Slide 3.jpg` or `3.jpg`. Captions in the script are filled in, and
  `[REPLACE IMAGE 1 WITH 2]` brings in the second picture. From there they work like a deck's pictures: full screen, joined together, or
  beside a quotation. **Files**, at the top, has **Look again**, which finds files added since, and **Change folder…**. The app keeps its own copy of the ones you use.
- **A clip to play** (`[Cut away to play "Song of the harbour"]`) finds its sound or video file by name and makes a **Clip card**. The app
  never changes the edit, so the list says how long a gap it needs and where: open up that much space, then export it. If the clip plays instead
  of something being read out, it says to check whether those words need cutting. For proper footage, choose **The video itself** and **Add**
  puts the file on the timeline as it is. A clip on a website stays a note.
- **A graphic the script describes** ("Could we have a graphic to show…") opens as **Custom, with a chatbot**. What was asked for is
  already under **What should it show?**, and its length covers the paragraph it goes with. The prompt also has that paragraph, and
  what's said in the recording with the time of each phrase, so the animation can be made to fit the voice. Read it over, **Copy the prompt**,
  paste it into your chatbot, then paste its answer back and **Try it**. The list says **Needs its code** until then, and **Export all
  ready** skips it. Each moment should be a setting under **Adjust it**, to nudge if it's early or late.
  If the cut changes, even in the middle of it, the list says **Its words have moved**: **Move it with them** moves each moment to where its
  words are now, and changes its length to match. Your nudges are kept. If a moment's words have gone, it stays at the same time and the list names it for you to check. Untick **Give the chatbot what's
  said, and when** if those words shouldn't go to an outside chatbot. If the script gives terms in capitals, the list also offers them as
  Slide Rebuilder or Text. **Just a note** makes nothing for it.
- **Needs about 2 more seconds to be read** on a row means its words go too soon (see **Too quick to read**). It still exports.
- Notes to the editor are listed for you to deal with.
- **Not yet** beside a cue means its words aren't on the timeline.
- Click a time to move Resolve's playhead there. Nothing in this window changes the timeline.
- Scripts are saved on this Mac with their graphics. **Clear all** empties the window, ready for another video, and takes the script's graphics out of the main window's
  forms. The script and its graphics are kept under **Ones you've worked on**: **Open** goes back to one. **Remove**
  takes one off that list; its exported files stay. Opening a graphic replaces what's in that graphic's form (**Undo** brings it back).
- Speech recorded on a separate sound file isn't read yet: the words come from the video clips' own sound.
- Without Resolve, the list and **Open** still work, without times.

**No script?** In the same window, choose **Choose a deck or pictures…**, or drop them in: a PowerPoint or PDF, pictures, audio and video clips, or a mix.
Each slide and file gets a row, and everything above about opening, joining, **Made as**, **Background** and exporting works the same.

- **Slides are placed by what's said** on Resolve's timeline: the words on a slide, in its notes and in its pictures' alt text. They
  needn't be read out, or be in the deck's order, and slides the video doesn't use are left alone.
- A **time** means the app is confident of it. **Probably 4:10** is worth checking: click it to go there in Resolve, then **That's right** or
  move it. Once you've timed its graphic, or exported it, it has the time you gave it. **Not placed** means there wasn't enough to go on, which is usual for a slide that's only a picture. A picture or clip whose file name is said is only ever a **Probably**.
- **Put it at the playhead** places one where Resolve's playhead is. **Find it in what's said…** shows the transcript, with a search: click the
  word it comes in on. Both are in the **⋯** menu too, for moving one that has a time. Slides you place help the app place the ones around them.
- If the cut changes, one you placed stays with the words it was put at. **Forget where you put it** (**⋯**) lets the app place it again.
- **Hide the ones not placed** shortens the list when a deck covers more than one video. For the next video, open its timeline and
  **Read the timeline again**.
- **A PDF of slides** works too, one row a page. A page with a picture or chart and bullets starts as **Full screen: picture and bullets**: the picture cropped from the page
  beside its bullets, which come in as they're said. If the crop isn't right, use **Cropped** on the slide's row. A very wide picture, or a page with a formula, starts as the whole page, with
  that as another choice (it isn't offered when the picture can't be told from the words). One that's only words can be a side panel, or its words full screen:
  read them over, as a PDF doesn't say what order its words go in. Pages that build up one slide are joined as one graphic; **Separate them** undoes it. Its pictures
  can only be cropped from the page, so use the .pptx if there is one. A scanned PDF has no words to go by: place its pages yourself. A script's deck can be a PDF too: its slides go by the numbers printed on them.
- **Add pictures…** puts more on the list. To change the deck, use **Deck**, then **Change deck…**.

**Add a graphic…** puts one on the list that nobody asked for. Choose the kind, and type its words if you have them: they're in it when you open it, and timed to what's said.
It starts on the frame Resolve's playhead is on, and **⋯** moves it. **Just a note** is a reminder with nothing to make. For a video with no script or deck,
**Start an empty list** in the **Script…** window. One you've opened but not filled in says **Nothing in it yet**, and isn't exported.

**Only have notes?** An email, notes from a chat, or nothing but the video: your own chatbot can turn them into a list. Choose **Only have notes?** in the
**Script…** window, or **Suggest…** on a list you've started, to add to it. That includes a script with no cues in it, whose list starts empty.

1. **Copy the prompt** into a new chat, or **Save as a file…** and attach it. The window lists what's in it: what's said on Resolve's timeline (or the script, before there's a
   cut), the deck's words and the files' names. **See the whole prompt** shows every word. The app sends nothing itself, so check it's all right to share with the chatbot you use.
   If you've been told anything else, paste or type it in **Anything to add?** first, in any order. You can leave that empty.
2. Paste its whole answer back and **Check the answer**. Untick any you don't want, then add them. They're rows like any other: open, change, time and export them.

- It can suggest quotes, text, points, names, figures, charts, tables, timelines, steps, the deck's slides, your files, and custom graphics (which open with their own prompt). Things that
  aren't graphics, such as "cut the cough", come back as a note for you.
- **Places come from the words.** The app finds the words each one comes in on. If they aren't there, it says its place is a guess. **⋯** has **Put it at the playhead** and **Find it in what's said…** to move one.
- **Quotes must be word for word** in what's said, your notes, the script or the deck, or they're refused. **Figures** that aren't in any of them are pointed out and start unticked. That can't
  catch everything: read each one, and check names and spellings, as the transcript mishears some.
- **Copy these for the chatbot** gives you what to paste back when some of its answer can't be used.

### Captions from the deck

Pictures from a **.pptx** bring what the deck says about them: their **alt text**, and any line in the **slide's notes** that credits a picture
(or all of the notes, if they're short). They're offered under each picture's **Caption**. Click one to use it, and again to take it off.
You can change the words once they're in, or type your own.
With several pictures, **Alt text as captions** and **Slide notes as captions** fill in all the ones without a caption. In the Slide Rebuilder
the **Caption** box is on the Content tab, and the caption goes in as a piece under its picture. Nothing's added unless you choose it, as alt text is
often only the title of the web page a picture came from.

### Made as

Under the Stage card, **Made as** turns a graphic into another kind with the same content, colour, background and place on the timeline:

- **Pictures** (Slides, Pictures, Carousel, a side panel's images, or a rebuilt slide's): one at a time, side by side, in a grid, a carousel,
  or a side panel. Crops and captions come too.
- **Words** (Side panel, Text, Quote, Pop-up box, or a rebuilt slide's): any of those, or **Full screen: Slide Rebuilder**, with the lines coming in one at a time.

The graphic you started from stays as it was on its own tab. If the other kind already has work in it, the app asks first. Times start again,
as they belong to the other layout, but going back to one whose content hasn't changed brings its times back.

### Words timed to what's said

For a statement in **Text**, **From what's said…** (beside Import from .pptx) times each word to when the presenter
says it, so a phrase builds up in time with the voice, with no slide or script needed. Set Resolve's **In and Out**
round the words, or put the playhead just before them: the dialog shows what's said from there (and, faded, the ten
seconds before), with the sentence picked (to the Out, or to a full stop or pause). Drag across the words you want, as
you'd select text, or shift-click a word to stretch the choice to it, earlier or later. "Um", "uh" and Resolve's
"(...)" are left out. If the clip there isn't transcribed, that's done first (see **Transcribing** above). **Use these words** puts them in the Text (correct a misheard word
afterwards: the timing stays) on the **Word by word** style. If the Text already has words, **Time the words I have**
finds them in what's said instead and says which weren't heard; each of those comes between the words either side.

**On screen before it's said** (0.1 s to start with) brings each word in just ahead of the voice, which reads as in
time; **Stays after the last word** sets the hold. The graphic starts half a second before the first word and goes on
Resolve's timeline there with **On the timeline**. Each word is a bar on one **Words** row under the preview, to drag
one that's off. Under Timing: **Words to come**: **Hidden till said** (each pops in as it's said) or **Dim, lit as
said** (the whole phrase is there, dim; each lights as it's said and the word being said is on a box: the graphic's
colour over footage, white on the brand background, or the colour chosen for starred words). **Starred words pop as
they come** pops `*starred*` words as they're said. **On screen**: **All the words**, or **A few at a time** (about five,
or as many as you set), on one line along the bottom as subtitles: each run comes in as it's said and the next replaces
it, breaking early at a comma, full stop or pause; starred words are bold, and over footage it starts with a soft
shadow.

### Podcast videos

**Podcast** in the header (before Templates) turns an episode's audio and its SRT transcript into a branded video for
YouTube, all from one episode project:
- **the video:** 1080p, the whole episode, with pull quotes as they're said, a guest card, chapter cards and an end card with a QR code
- **vertical shorts** for social media
- **a silent quote reel** for screens with no sound

Episodes are kept in the app: **Other episodes…** goes back to the list, and every change is saved as you go.

**The audio and transcript.** **Choose the audio…** picks the episode's file (MP3, WAV, M4A, AAC, AIFF or FLAC). It's
used where it is, not copied, so don't move it before exporting. **Add the transcript (SRT)…** reads the captions file
your transcription tool makes. Speaker labels aren't needed, and tags and markers such as `[MUSIC]` are left out. The
transcript shows as sentences on the left, with **Follow** keeping the one being said in view. Click a time to listen
from there. Until the audio is chosen, the preview runs for the transcript's length.

**Cards.** Drag across words in the transcript (shift-click to stretch the choice), then choose one of:
- **Add as quote:** a pull quote of those words, shown when they're said
- **Guest card here:** a name and role, where they start
- **Chapter here:** a chapter card and a YouTube chapter
- **Make a short:** see Shorts below

**Names said** lists the people who introduce themselves ("I'm …"), each with **+ card** to make their guest card
there. Type the name and role yourself: a name found this way can be wrong.

Every card is listed under **Cards** on the right. Open one to:
- edit its words
- move it with **−0.5 s** and **+0.5 s**
- change how long it's **Shown for**
- **Play** it

Opening a card also moves the preview to it. A quote uses what was said: if you change a word or two, the card shows
your words, and it says so.

Cards never cover each other. A card that comes while the one before (or the intro) is still showing waits for it, and
the list under the preview says how late it is. YouTube only shows chapters when there are three or more, each at least
10 seconds long, and the first at 0:00. If needed, the app adds a first chapter at 0:00, named after the episode.

**Suggest with a chatbot** (above Cards) asks your own chatbot to pick quotes, chapters and guest cards. Nothing is
sent from the app.
1. **Copy these for the chatbot**, then paste into a new chat. **Save as a file…** is for chatbots that cut long pastes short.
2. Paste the chatbot's whole answer back.
3. Tick the suggestions you want, then add them. Play one to hear it first.

Quotes the chatbot didn't take word for word from the transcript are listed with a note to paste back to it. The
summary it writes can be copied for the YouTube description.

**Look**, under the preview:
- the colour and background
- **Background motion:** Soft light, Floating shapes, Drawing lines, Waves, Dot ripple or Still. It loops without a seam behind the cards.
- **Text size**
- **Along the bottom:** the **Audio meter**, **Captions** (what's said, a line or two at a time, hidden while a quote or guest card shows), both, or **Nothing**
- the episode picture. With no picture, the brand's logo is used.

**Intro and end card:**
- **The intro** shows the picture and a title over the start of the episode, then the picture moves to the corner. The audio starts at 0:00, so captions and chapters stay in time.
- **The end card** comes after the audio, with what to do next, the web address and its QR code.

**Shorts** are vertical videos (1080 × 1920), from 15 to 90 seconds long, for YouTube Shorts, Reels and TikTok. Each
has the words burned in, a line at a time with the word being said lit, and the audio meter. To make one:
- pick words and choose **Make a short**, or open a quote and choose it there. Either way it takes the whole sentences around them.
- set its start and end under **Shorts** with **−1 s** and **+1 s**
- give it a title if you like

**Preview it** (or the tabs above the preview: **Full video**, each short, **Quote reel**) shows it. **Back to the
video** returns.

**The quote reel** is for screens with no sound: the quotes alone, larger, one after another, then the end card. It
loops round without a seam. Under **Quote reel** on the right:
- set how long **Each quote at least** shows. Longer quotes stay longer.
- untick quotes to leave out of the reel. They stay on the video.

It has its own Play in the preview, as it has no audio.

**Export**, under the preview:
1. Choose the **Folder**. It's kept for the episode.
2. Tick what to export: the video, each short and the quote reel. **All**, **None** and **Only** Video, Shorts or Reel are quicker.
3. Click **Export**.

Each export shows its progress, with **Cancel**, then **Show in Finder** once it's done. They're in the main exports
list too.

| What | File |
|---|---|
| The video | `Podcast_<episode>_v01.mp4` |
| Captions, for YouTube's own captions | `Podcast_<episode>_v01.srt`, beside it |
| Chapters, to paste into the description | `Podcast_<episode>_v01_chapters.txt`, beside it |
| A thumbnail | `Podcast_<episode>_v01_thumbnail.png`, beside it |
| Each short | `PodcastShort_<title or start>_v01.mp4` |
| The quote reel (no sound) | `PodcastReel_<episode>_v01.mp4` |

Exports are never overwritten: the next export of the same name is `_v02`.

A 30-minute episode takes a few minutes to export. The drawn parts are kept, so exporting again after changing one
quote only draws that quote again. A short or the reel takes a minute or two.

### Templates

A template is a graphic's settings saved under a name, as a starting point. The two
buttons under the graphic types:

- **Save as template…** saves the graphic you're on. Choose **Team** (shared with
  everyone through the Team Folder) or **Mine** (this Mac only), and optionally a folder: pick one
  or type a new name ("Speakers", "Events", "Schools"). Tick **Include the text** (with its pictures on graphics that have them, or the callouts and still on a Callout) to
  keep everything, e.g. a regular speaker's lower third; leave it off to keep only the
  look (colour, background, layout, style, timings, text size, chart and stat colours).
  If the name is taken in that folder, you're asked whether to **Save as a new
  version** ("Name v2") or **Replace it** (for everyone, if it's a team one).
- **Templates…** lists the templates for the graphic you're on, by Team or Mine, in
  their folders (click a folder to open it), each with a small picture of it. The
  last few you used on this Mac are at the top under **Recently used**. The search
  looks through names, folders and who saved them, in Team and Mine at once. **Use**
  loads one: a "Look" template changes the look and keeps your words and pictures; a
  "Look + text" one replaces the whole graphic. **Edit** renames a template or moves it to
  another folder (type a new one, or leave it empty for none), for templates you could
  delete. **Deleted templates…** lists the ones deleted from the tab you're on, with
  **Restore** to bring one back as it was (as "Name v2" if its name has been used since).
  Deleted and replaced templates are kept in `.history` and never removed.
- **Save as template…** on a finished export in the **Exports** list saves that
  graphic as a template, whichever graphic you're on.

The picture is a still from the middle of the graphic (the first slide's middle on
Slides), made a few seconds after saving. A look-only template's picture
shows the words the graphic had when it was saved.

Pictures (slides, chart pictures, slides from a deck, icons and other SVGs, GIFs) are copied
to the Team Folder with a team template, so it opens on any Mac. Team templates need the Team Folder available.

**Deleting:** **×** on a template you saved (or any of yours under Mine). Only the
person who saved a team template can delete it, except on an admin Mac: add
`"admin": true` to that Mac's `settings.json` (in `~/Library/Application
Support/Motion Graphics Maker`) and restart the app. Replaced and deleted templates
aren't gone: they're moved to the hidden `.history` folder inside the templates folder
(`<Team Folder>/templates/.history` for team ones), so
one can be put back by moving its file to `templates/<type>/` and dropping the end of
its name after the id (`<id>.json`).

### Settings

**Settings** (⚙ at the top right) has six parts:

- **Brands**: your organisation's colours, fonts, backgrounds, watermark and logos, as Brand Profiles, with **Import Brand Pack…** and **Export pack** to pass one on as a `.mgmbrand.zip`. See [Brand setup and team sharing](brand-setup.md). A brand on this Mac goes to the team with **Share with team** on its card (with a Team Folder set), and **Update team copy** passes later changes on.
- **Export**: the folder, format, size and frame rate new exports start with.
- **Team Folder**: a synced folder (SharePoint/OneDrive, Google Drive, Dropbox or a server) for Team templates, Team graphics and shared brands, and a team support contact.
- **Integrations**: DaVinci Resolve on, off or Auto.
- **Updates**: whether the app checks for new versions; it always asks before downloading one, and **Go back to** (in the version menu) returns to the one before.
- **About**: the version, the licence, where to get help (the brand's support contact and the project), and the free software it's made with. **About Motion Graphics Maker** in the app menu opens it.

### Moving from version 3

Version 4 uses version 3's data folder (`~/Library/Application Support/Motion Graphics Maker`), so the Exports list,
settings, draft and pictures are all there. The first time it opens, it copies that folder beside itself as
**Motion Graphics Maker backup** and the date (the desktop app's own browser files are left out), and notes in
`version-4.json` that it's done. To go back to version 3, quit, put the copy back in the folder's place and reinstall
version 3. Once version 4 works, **Settings › Updates** offers **Move version 3 to the Trash** (only while version 3 is there and not
open), so there's one app to open; Resolve's scripts already open version 4, and its titles stay.

### Reporting a problem

If something goes wrong, or the app can't do something you need, use **Copy debug info** in the version menu (the
version number at the top left) and send it to your support contact (shown there, from the brand or the Team Folder).
Say which graphic, what you did and what happened. A screenshot, or the
exported file, helps; a Team template or the graphic's words make it easier to repeat.
