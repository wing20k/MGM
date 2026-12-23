// The prompt for a Custom graphic: what your own chatbot needs to write a drawing
// function the app can run. Built from the brand's own colours and the graphic's area,
// so it stays right if they change. Also: taking the code out of its answer, and
// turning a problem into words to paste back to it.
import { PALETTES } from "../src/mgm/colours";
import { heardPart } from "./heard";
import { customArea, type CustomProps, straightOver } from "../src/mgm/custom";
import { FULL_AREA } from "../src/mgm/layouts";
import { colourById, COLOURS, onWhite } from "../src/mgm/shared";

// The full-screen area at 1080p (LayoutFrame), which the code's area sits in.
const AREA = { width: 1920 * FULL_AREA.w, height: 1080 * FULL_AREA.h, u: 1 };

/** The smallest words the code may draw, in 1080p px: the templates' smallest (a chart's axis labels). */
export const MIN_TEXT = 26;

const EXAMPLE = `const settings = {
  size: { label: "Circle size", size: 120 },
  circle: { label: "Circle", place: [0.5, 0.5] },
};

function draw(ctx, t, info) {
  const { width: W, height: H, u, colours, settings: s } = info;
  // A circle that grows in over the first second, then pulses gently.
  const k = info.ramp(t, 0.2, 1);
  const r = (s.size + 10 * Math.sin(t * 3)) * u * k;
  ctx.fillStyle = colours.ink;
  ctx.beginPath();
  ctx.arc(W * s.circle[0], H * s.circle[1], r, 0, Math.PI * 2);
  ctx.fill();
}`;

// Free rein: the scene is the code's own, in a card on the brand background, or (straight)
// drawn over the video with nothing behind it.
const FREE_LOOK = {
  card: "Make it look as good as you can: a proper illustrated, cinematic scene, not a diagram. Fill the whole canvas with your own background (sky, water, ground, whatever the scene needs). Choose your own colours, lighting and mood. Use depth (near and far layers), gradients, glow, blur, texture, weather, particles and camera moves (push-ins, shake, parallax) wherever they help. Characters can have real colours and personality.",
  straight:
    "Make it look as good as you can, with your own colours, glow, texture and movement wherever they help. But never paint a background or fill the canvas: it plays over video, which must show through everywhere you don't draw. Keep lines and words solid and bright enough to read over a busy shot (a soft glow or a faint dark edge helps). Don't move a camera (push-ins, shake, parallax): only your drawing would move, not the video under it.",
};
const freeStyle = (seconds: number, fades: string, straight: boolean) => [
  "## The style",
  straight ? FREE_LOOK.straight : FREE_LOOK.card,
  "",
  `It lasts ${seconds} seconds. Give it a beginning, a middle and an end, and let it settle for the last second or so, so the editor can cut away.${fades}`,
  "",
  "One safety rule: nothing may flash more than three times in any one second (the broadcast limit for photosensitive viewers). Lightning and the like are fine, with a flicker, as long as each one is spaced out.",
  "",
];

// What a free-rein scene's settings should cover: shared by the prompt and Ask for settings.
const FREE_SETTINGS_WHAT = [
  "Aim for 8 to 12 entries, covering what an editor would want to change:",
  "- the words of anything written on screen (each caption, label or countdown line its own words entry);",
  "- when each beat of the story happens (seconds);",
  "- where things go: a place for the main subject, one for each block of words on screen (a caption, a label, a counter, a headline), and one for any other thing an editor might want out of the way of something in the video (a second character, a sign, a sun). Not for the background (the sky, the ground, the paper): that fills the scene;",
  "- the size of the main subject;",
  "- the two or three colours that set the mood (the sky, the main subject, any glow);",
  "- amounts, like how much rain, how many stars, how thick the smoke (numbers with a sensible min and max).",
  "",
  "Settings only adjust the scene: they must never make it simpler. Keep all the detail, layers and effects, and read each setting as info.settings.name in draw, never the number written in the code, so the editor's changes take effect. It's the value itself, not the { label, … } entry: info.settings.caption is \"Crossing the Tay\", info.settings.boat is [0.3, 0.62], info.settings.rain is 300 (not info.settings.caption.words). A place is where that thing's centre goes, across and down: use both numbers, so it moves whichever way it's dragged, and draw everything that belongs to it (its shadow, its glow, its trail) from there, so it all moves together.",
  "",
  "```js",
  "const settings = {",
  '  strikeAt: { label: "First lightning", seconds: 2.6 },',
  '  caption:  { label: "Caption", words: "Crossing the Tay" },',
  '  captionPlace: { label: "Caption place", place: [0.5, 0.88] },',
  '  boat:     { label: "Boat", place: [0.3, 0.62] },',
  '  boatSize: { label: "Boat size", number: 1, min: 0.5, max: 2 },',
  '  sky:      { label: "Sky colour", colour: "#101b2b" },',
  '  rain:     { label: "Raindrops", number: 300, min: 50, max: 600 },',
  "};",
  "```",
  "",
  "Kinds: size (1080p pixels, multiply by u), place ([x, y] fractions of the width and height), words, colour (a hex colour), seconds, number (with min and max). A scale or a multiplier is a number, not a size. If you send corrected code later, keep the same names.",
];

const FREE_SETTINGS = [
  "## Settings the editor can change",
  "The editor will want to adjust the scene without asking you again, so put a settings list at the top of the code, outside draw.",
  ...FREE_SETTINGS_WHAT,
  "",
];

/** Ask for settings, for a free-rein scene: the same scene, with a fuller settings list. */
export const ASK_FOR_SETTINGS_FREE = [
  "Thanks, that's great. Please send the same scene again, looking exactly the same, with a fuller settings list at the top of the code (outside draw) so I can adjust it in the app without asking you each time. Keep any settings it already has, with the same names.",
  "",
  ...FREE_SETTINGS_WHAT,
  "",
  "Send the whole code again in one ```js block.",
].join("\n");

/** The most photos a set takes: enough for a year's work, few enough to draw every frame. */
export const MAX_PHOTOS = 200;
/** How wide (or tall) a photo in a set is kept: plenty for a tile, soft if drawn full screen. */
export const PHOTO_SIZE = 768;

const ratioName = (r: number) => {
  const known: [number, string][] = [[16 / 9, "16:9"], [4 / 3, "4:3"], [3 / 2, "3:2"], [1, "square"], [9 / 16, "9:16"], [3 / 4, "3:4"], [2 / 3, "2:3"]];
  const hit = known.find(([k]) => Math.abs(k - r) / k < 0.03);
  return hit ? hit[1] : `${r.toFixed(2)}:1`;
};
const orientation = (r: number) => (r > 1.03 ? "landscape" : r < 0.97 ? "portrait" : "square");

/** A photo set's shapes in words, for the prompt: "all 16:9 landscape, 768 × 432". */
export const describePhotos = (sizes: { width: number; height: number }[]) => {
  if (!sizes.length) return "";
  const groups = new Map<string, { n: number; w: number; h: number; r: number }>();
  for (const { width, height } of sizes) {
    const r = width / Math.max(1, height);
    const k = `${ratioName(r)} ${orientation(r)}`;
    const g = groups.get(k) ?? { n: 0, w: width, h: height, r };
    g.n++;
    groups.set(k, g);
  }
  const sorted = [...groups.entries()].sort((a, b) => b[1].n - a[1].n);
  const [name, top] = sorted[0];
  const shape = name.replace("square square", "square");
  if (top.n === sizes.length) return `all ${shape}, ${top.w} × ${top.h} pixels`;
  const rest = sizes.length - top.n;
  return `mostly ${shape} (${top.n} of ${sizes.length}, ${top.w} × ${top.h} pixels); the other ${rest === 1 ? "one is" : `${rest} are`} ${sorted
    .slice(1)
    .map(([k]) => k.replace("square square", "square"))
    .join(", ")}`;
};

/** What the prompt says about a photo set: how many, and their shapes (describePhotos). */
export type PhotoSet = { count: number; shapes: string };

const photosPart = (set: PhotoSet) =>
  [
    "",
    `Your code also gets a set of ${set.count} photos, as info.photos (each { bitmap, width, height }, to draw with ctx.drawImage). I haven't attached them and you don't need to see them: they're interchangeable stills (screen grabs, say) for the code to use as the description says. They're ${set.shapes}, made small for speed (about ${PHOTO_SIZE} pixels on the long side), so they look right as tiles, thumbnails and cards, but soft if one fills the screen.`,
    `The editor may add or take away photos without asking you again, so make the code work for any number, from 1 to ${MAX_PHOTOS}, not exactly ${set.count}: work layouts out from info.photos.length, and use every photo. Crop each one to the shape you need (drawImage with a source rectangle) rather than stretch it, in case some are a different shape.`,
    "Drawing this many photos every frame is fine, but don't use shadowBlur or ctx.filter on each one: at 4K that's too slow. Draw shadows and edges as plain shapes.",
  ].join("\n");

/** The whole prompt to copy. */
/** The code to start from, for Copy the prompt with this code: change it, don't start again. */
const startFromPart = (code: string) => [
  "## Start from this code",
  "This code already works in the app. Start from it rather than writing something new: keep what the description above doesn't ask to change (how it looks, its timing, its settings and their names), and change what it does ask for. Keep the settings list, adding entries for anything new worth adjusting. If something in the description and the code disagree, the description wins.",
  "",
  "```js",
  code.trim(),
  "```",
  "",
];

export const buildCustomPrompt = (p: CustomProps, pictureCount: number, photoSet?: PhotoSet, startFrom?: string) => {
  const { drawW, drawH, title, h: titleH } = customArea(p, AREA);
  const straight = straightOver(p);
  const w = Math.round(drawW);
  const h = Math.round(drawH);
  const footage = p.backdrop === "footage";
  const white = onWhite(p.colour);
  const bg = colourById(p.colour);
  const brand = PALETTES.find((x) => x.id === "brand")?.colours ?? [];
  const named = COLOURS.filter((c) => brand.includes(c.hex)).map((c) => `${c.name} ${c.hex}`);
  const asked = (p.description ?? "").trim();
  const free = !!p.freeRein;
  const fades =
    p.animation === "none"
      ? ""
      : ` The app fades the whole ${free && !straight ? "card" : "thing"}${p.animation === "in" ? " in at the start" : p.animation === "out" ? " out at the end" : " in at the start and out at the end"} (about half a second), so don't add ${free ? "fades of your own" : `a fade of your own${p.animation === "in" ? "" : " at the end"}`}.`;
  return [
    straight
      ? "You're writing a piece of animation code for a university video. A motion graphics app runs it and plays the result straight over video footage, with no background and no card: your canvas is the whole frame and starts see-through, so everything you don't draw shows the video underneath. Draw only the things themselves (lines, shapes, words, glows)."
      : free
      ? "You're writing a piece of animation code for a university video. A motion graphics app runs it and places the result as a card on our branded background, with our logo and title round it. Inside the card it's entirely yours: draw a complete, finished scene."
      : "You're writing a short piece of animation code for a university video. It's drawn by a motion graphics app that puts our brand (background, logo, title, fonts) round it, so you only draw the animation itself.",
    "",
    "## What to animate",
    asked || "(No description given: ask me what I'd like before writing code.)",
    startFrom?.trim() ? "\nThis is a change to code that already works: it's at the end, under Start from this code." : "",
    title
      ? straight
        ? `\nThe app shows this title at the top of the frame: "${title}". Don't repeat it, and keep the top ${Math.round(1080 * FULL_AREA.y + titleH)} pixels (at 1080p) clear of anything important.`
        : `\nThe app shows this title above your area: "${title}". Don't repeat it.`
      : "",
    pictureCount
      ? `\nI've attached ${pictureCount === 1 ? "a picture" : `${pictureCount} pictures`}. ${pictureCount === 1 ? "It's" : "They're"} given to your code as info.pictures, in the order attached (each { bitmap, width, height }, to draw with ctx.drawImage). Use ${pictureCount === 1 ? "it" : "them"} as the description says.`
      : "",
    photoSet && photoSet.count ? photosPart(photoSet) : "",
    "",
    ...heardPart(p.heard),
    ...(free ? freeStyle(p.durationInSeconds, fades, straight) : []),
    ...(free ? [] : ["## What it goes on",
    footage
      ? "Video footage: your canvas starts see-through, and everything you don't draw shows the footage. Keep shapes solid and clear enough to read over a busy shot."
      : `Our ${bg.name} background (${bg.hex}), which the app draws. Your canvas starts see-through, so don't fill it with a background.`,
    `Draw in ${white ? "black" : "white"} (info.colours.ink) for the main shapes and words. For colour, use the brand's (also in info.colours.brand): ${named.join(", ")}. Only use ones that stand out clearly ${footage ? "over footage" : `on ${bg.name}`}, and not too many.`,
    "Text: use info.font (the active brand font) for any words, sized with u (below). Keep words to short labels; the app does titles.",
    "",
    "## The style",
    "Clean, simple and smooth, like good motion graphics in a lecture video: one clear idea, a few shapes, eased movement (nothing linear or jerky), nothing flashing. Make the main shapes big enough to fill most of the area's height, and keep words clear of edges, lines and each other at every moment, including once things have moved or overlapped. It should come to rest and hold for the last second or so, so the editor can cut away.",
    `It lasts ${p.durationInSeconds} seconds. Time it to fit.${fades}`,
    ""]),
    "## The code",
    "Write one JavaScript function called draw. The app calls it for every frame:",
    "",
    "```js",
    "function draw(ctx, t, info) { … }",
    "```",
    "",
    free
      ? "- `ctx` is a 2D canvas context (CanvasRenderingContext2D, on an OffscreenCanvas), cleared before each frame. Gradients, `ctx.filter` (blur and the like), `shadowBlur`, composite modes and paths all work."
      : "- `ctx` is a 2D canvas context (CanvasRenderingContext2D), cleared before each frame.",
    "- `t` is the time in seconds of the frame being drawn (0 to info.duration).",
    `- \`info.width\`, \`info.height\`: the canvas in pixels. At 1080p it's ${w} × ${h}; 4K is twice that. Lay things out as fractions of the width and height.`,
    `- \`info.u\`: how many pixels one 1080p pixel is (1 at 1080p, 2 at 4K). Multiply line widths, sizes${free ? ", blur amounts" : ""} and font sizes by it, so 4K looks the same.`,
    free
      ? `- \`info.colours.brand\`: the university's colours (${named.join(", ")}), there if they suit the scene; you don't have to use them.`
      : "- `info.colours`: { ink, brand (a list), background (null over footage) }.",
    free
      ? "- `info.font`: a font family for any words, e.g. `${36 * u}px ${info.font}`. Words are optional; the app does titles."
      : "- `info.font`: the font family, for ctx.font, e.g. `${36 * u}px ${info.font}`. Give sizes in px: the editor's Text size setting scales every font you set.",
    `  Any words must be readable in a video on a projector or a phone: ${MIN_TEXT} × u px at the very least (the size of our smallest labels), and 36 × u or more for anything the viewer needs to read. Leave out small decorative text (a status bar, fine print) rather than draw it smaller.`,
    "- `info.settings`: the editor's values for your settings (below), by name: each one the value itself (words, a number, [x, y] or a colour).",
    "- `info.pictures`: the attached pictures, as above. They're drawn as they are: to draw a dark one-colour icon in white, draw it onto an OffscreenCanvas, set globalCompositeOperation to \"source-in\", fill it with the colour, then draw that.",
    ...(photoSet && photoSet.count ? ["- `info.photos`: the photo set, as above: a list of { bitmap, width, height }, in the editor's order."] : []),
    "- `info.duration`: the length in seconds.",
    "- Helpers (on info, and also as plain functions): `ramp(t, start, length, how)` gives 0 → 1 over `length` seconds from `start`, eased (`how`: \"out\" by default, \"in\", \"inOut\"); `ease.in`, `ease.out`, `ease.inOut` (0–1 in, 0–1 out); `clamp(v, lo, hi)`; `lerp(a, b, k)`; `random(seed)`, the same number from 0 to 1 for the same seed every time.",
    "",
    ...(free ? FREE_SETTINGS : []),
    ...(free ? [] : ["## Settings the editor can change",
    "The editor will want to adjust things without asking you again: move a part, change a label's words or size, a colour, when something comes in. So put a settings list at the top of the code, outside draw, with an entry for everything worth adjusting: the words of each label, the text sizes, the place of each main part, the main colours, and when each part comes in. Each entry has a label and one of size, place, words, colour, seconds or number:",
    "",
    "```js",
    "const settings = {",
    '  labelSize: { label: "Label size", size: 32 },            // a size in 1080p pixels (multiply by u)',
    '  sun:       { label: "Sun", place: [0.18, 0.25] },        // where its centre goes: fractions of width and height',
    '  sunWord:   { label: "Sun label", words: "Sun" },',
    '  water:     { label: "Water colour", colour: "#1b6b93" },',
    '  rainAt:    { label: "Rain starts", seconds: 2.6 },',
    '  drops:     { label: "Raindrops", number: 4, min: 1, max: 12 },',
    "};",
    "```",
    "",
    "In draw, read each one as info.settings.name, never the numbers written in the code, so the editor's changes take effect. It's the value itself, not the { label, … } entry: info.settings.sunWord is \"Sun\", info.settings.sun is [0.18, 0.25], info.settings.labelSize is 32 (not info.settings.sunWord.words). If you send corrected code later, keep the same names.",
    "",
    "Getting the settings right:",
    "- `size` is only for sizes in 1080p pixels (a radius, a font size, a line width). A multiplier, a scale or a fraction of the frame (a water level, say) is a `number` with a sensible min and max.",
    "- A place is where its part's centre goes, across and down: use both numbers, so the part moves whichever way it's dragged. Give a place only to a main part. Everything that belongs to it (its label, its rain, its arrows) is drawn from that part's place, so dragging the part moves them all together. A label can have a small offset from its part if it needs one, but not a place of its own.",
    "- Main lines and words are always info.colours.ink: don't make them a colour setting. Colour settings are for the brand colours you've chosen.",
    "- Keep the list to what an editor would really change: a dozen or so, not every number.",
    ""]),
    "The rules (the app is strict about these):",
    "- Everything must come from `t`. Frames are drawn out of order and on several pages at once, so don't keep anything between calls, don't count frames, and don't use Math.random(), Date.now(), performance.now(), timers or requestAnimationFrame (they're blocked). For randomness, use random(seed) with fixed seeds, e.g. random(i) for particle i.",
    "- Only draw on ctx. There's no page, no DOM, no network and no files: fetch, imports and the like are blocked.",
    free
      ? "- Each frame must draw in well under a second at 4K: be sensible with very large loops and heavy blur."
      : "- Each frame must draw quickly (well under a second at 4K): no huge loops.",
    "- No libraries, no `export`, no `import`, no HTML. Plain JavaScript in one code block; helper functions inside or beside draw are fine.",
    "",
    ...(free ? [] : ["Here's a tiny example of the form:", "", "```js", EXAMPLE, "```", ""]),
    ...(startFrom?.trim() ? startFromPart(startFrom) : []),
    "Answer with the whole code (settings and draw) in one ```js block, then a sentence or two on what it does. If I paste back an error, send the whole corrected code again.",
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
};

/** The code from a chatbot's answer: its first ```js (or any ```) block, or all of it. */
export const codeFrom = (answer: string) => {
  const fenced = answer.match(/```(?:js|javascript|jsx|ts|typescript)?[^\n]*\n([\s\S]*?)```/i);
  return (fenced ? fenced[1] : answer).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").trim();
};

/** A problem in words to paste back to the chatbot. */
export const problemForChatbot = (problem: { message: string; line?: number; at?: number }, code: string) => {
  const line = problem.line ? code.split("\n")[problem.line - 1] : undefined;
  return [
    `The app couldn't run your code${problem.at !== undefined ? ` (at t = ${problem.at.toFixed(2)}s)` : ""}:`,
    "",
    problem.message,
    problem.line ? `\nIt was on line ${problem.line}${line ? `: ${line.trim()}` : ""}` : "",
    "",
    "Please fix it and send the whole corrected code again, keeping to the rules in the first message.",
  ]
    .filter((l, i, all) => l !== "" || all[i - 1] !== "")
    .join("\n");
};

