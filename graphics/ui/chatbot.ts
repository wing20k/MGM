// The Slide Rebuilder's chatbot round trip, all by copy and paste (nothing is sent from the
// app): a prompt describing the slide and the moves the app can play, a labelled picture
// of the layout, and the chatbot's answer read back as steps, checked, with anything wrong
// listed to paste back. Tried by hand first (output/slide-trial, 10 Nov): the chatbots
// answered with an idea, a plan in the moves, and wishes for what the moves can't do.
//
// Places in the prompt and the plan are pixels on the frame (1920 × 1080, or a side panel's
// width × 1080), a piece's centre;
// the app keeps fractions of the frame. Places next to a piece name it, so the plan still
// works after the layout changes.
import { frameWidth, MOVE_IDS, MOVES, type MoveId, type Piece, pieceText, pieceTint, type RebuiltProps, SIDES, sharedSizes, type Side, type Step, type Target, type Where, stepAt, canGoByLine, LINE_GAP, stepLines, wordLines } from "../src/mgm/rebuilt";
import { activeColours, bgImageUrl, colourById, darkInk, inkOf, wrapText } from "../src/mgm/shared";
import { paletteById, normaliseHex } from "../src/mgm/colours";
import { SHAPE_LABEL, shapePath, wordsInset } from "../src/mgm/shapes";
import { newId } from "./api";
import { brandLogoView, isBrandLogoSrc } from "../src/mgm/logos";
import { onWhite } from "../src/mgm/shared";

// The frame's width at 1080p: the picture's, or a side panel's. Each way in (the prompt, the
// picture, reading a plan) sets it from the graphic first.
let W = 1920;
const H = 1080;
const px = (v: number, of: number) => Math.round(v * of);

// What each move takes besides piece, at and seconds, in the plan's words.
const SETTINGS: Partial<Record<MoveId, string>> = {
  appear: '"place" (optional): where it appears instead of its own place',
  "fade-in": '"place" (optional), as for appear',
  "pop-in": '"place" (optional), as for appear',
  "grow-in": '"from": the edge it grows from, "bottom", "top", "left", "right" or "centre"',
  "fly-in": '"from": a side or corner ("left", "top-right"…), or a point it starts from',
  "drop-in": '"from" (optional): a point or next to a piece. "bounce": "none", "small" or "big". "turns": how far it spins on the way (0.25 is a quarter turn)',
  "glide-in": '"from" (optional): a point or next to a piece; without one, from just below',
  move: '"to": where it goes (a point or next to a piece). "path": "straight" or "arc". "scale" (optional): its size at the end, 1 as now. "turns" (optional)',
  fall: '"to": where it lands, a point or next to a piece. "bounce" and "turns" as for drop-in',
  spin: '"turns": how far (default 1)',
  "fly-out": '"to": the side or corner it leaves by',
  "shrink-out": '"to": the edge it shrinks into, "bottom", "top", "left", "right" or "centre"',
  "fall-out": '"turns" (optional)',
};

const WHERE_WORDS: [string, Where][] = [["onto", "onto"], ["above", "above"], ["below", "below"], ["leftOf", "left"], ["rightOf", "right"], ["inPlaceOf", "same"]];

/** A step's place in the plan's words: a side, a point, or next to a piece by name. */
const placeWords = (v: Step["from"], pieces: Piece[]) => {
  if (!v) return undefined;
  if (typeof v === "string") return v;
  if ("x" in v) return [px(v.x, W), px(v.y, H)];
  const name = pieces.find((p) => p.id === v.piece)?.name ?? "?";
  const word = WHERE_WORDS.find(([, w]) => w === (v.where ?? "onto"))?.[0] ?? "onto";
  return { [word]: name };
};

/** The app's steps in the plan's words, for the prompt (the starting point it can improve on). */
const stepsInWords = (p: RebuiltProps) => {
  const pieces = p.pieces ?? [];
  return [...(p.steps ?? [])]
    .filter((s) => MOVES[s.move] && pieces.some((q) => q.id === s.piece))
    .sort((a, b) => stepAt(a, p.itemTimes) - stepAt(b, p.itemTimes))
    .map((s) => {
      const out: Record<string, unknown> = { piece: pieces.find((q) => q.id === s.piece)!.name, at: Math.round(stepAt(s, p.itemTimes) * 100) / 100, move: s.move };
      if (typeof s.seconds === "number") out.seconds = s.seconds;
      const inPlace = ["appear", "fade-in", "pop-in", "grow-in"].includes(s.move) && s.from && typeof s.from === "object";
      if (s.from) out[inPlace ? "place" : "from"] = placeWords(s.from, pieces);
      if (s.to) out.to = placeWords(s.to as Step["from"], pieces);
      for (const k of ["path", "bounce", "turns", "scale"] as const) if (s[k] !== undefined) out[k] = s[k];
      if (stepLines(s, pieces)) {
        out.byLine = true;
        if (typeof s.lineGap === "number") out.lineGap = s.lineGap;
      }
      return out;
    });
};

/** Whether a piece's first step now brings it in. */
const comesInLater = (p: RebuiltProps, q: Piece) => {
  const first = (p.steps ?? []).filter((s) => s.piece === q.id && MOVES[s.move]).sort((a, b) => stepAt(a, p.itemTimes) - stepAt(b, p.itemTimes))[0];
  return !!first && MOVES[first.move].kind === "in";
};

// The deck's own description, without Office's "with solid fill" and the like.
const describe = (q: Piece) =>
  q.kind === "text"
    ? `Words: "${(q.text ?? "").replace(/\s+/g, " ").slice(0, 120)}"${q.role === "title" ? " (the title)" : ""}${wordLines(q).length > 1 ? ` (${wordLines(q).length} lines)` : ""}`
    : q.kind === "shape"
      ? `A ${SHAPE_LABEL[q.shape ?? "rect"] ?? "shape"}${q.fill ? "" : " (outline only)"}${q.text?.trim() ? ` with the words "${q.text.replace(/\s+/g, " ").slice(0, 120)}"` : ""}`
      : (q.about ?? "").replace(/\s+with solid fill\b|\s+solid fill\b/gi, "").trim() || "A picture";

/** The prompt to paste into a chatbot, with the labelled picture attached. */
export const buildPrompt = (p: RebuiltProps, { notes }: { notes: boolean }) => {
  W = frameWidth(p);
  const pieces = p.pieces ?? [];
  const rows = pieces
    .map((q) => `| \`${q.name}\` | ${describe(q).replace(/\|/g, "/")}${q.link ? ` (in group \`${q.link}\`)` : ""} | ${px(q.x + q.w / 2, W)}, ${px(q.y + q.h / 2, H)} | ${px(q.w, W)} × ${px(q.h, H)} | ${comesInLater(p, q) ? "comes in later" : "there from the start"} |`)
    .join("\n");
  const moves = (["in", "move", "emphasis", "out"] as const)
    .map((kind) => {
      const title = { in: "Entrances (the piece wasn't on screen)", move: "Moving (the piece is on screen)", emphasis: "Emphasis (the piece stays where it is)", out: "Exits (the piece leaves)" }[kind];
      const list = MOVE_IDS.filter((id) => MOVES[id].kind === kind)
        .map((id) => `- \`${id}\`: ${MOVES[id].hint}.${SETTINGS[id] ? ` ${SETTINGS[id]}.` : ""}`)
        .join("\n");
      return `**${title}:**\n${list}`;
    })
    .join("\n\n");
  const current = stepsInWords(p);
  const words = notes && p.notes?.trim() ? `\n**Speaker notes:**\n\n${p.notes.trim().split("\n").map((l) => `> ${l}`).join("\n>\n")}\n` : "";
  return `You are helping animate a slide from a university lecture. It's being rebuilt as a short animated graphic for a course video, which plays while the lecturer talks over it. The slide's pieces are already cut out and placed.${p.layout === "panel" ? ` It's on a side panel: a tall panel ${W} pixels wide and ${H} high at the ${p.side ?? "left"} of the video, on our branded background, which slides in over the footage with everything on it. Anything moving outside the panel is cut off at its sides, so keep the pieces in a column or a stack that suits a tall, narrow space.` : p.backdrop === "footage" ? " It goes over the video itself, with no background of its own: the pieces sit straight on moving footage, shown grey in the picture, so words need to stay readable (a panel behind them helps)." : ""} Your job is to decide how they move, so that the motion makes the slide's point.

A picture is attached: the slide as it's laid out now, with each piece outlined and labelled by name. A faded piece comes in later in the steps it has now, and is also shown on its own under the slide.

Answer with one or two sentences saying what your animation shows and why, then the plan as JSON in a single code block, in the format below.

## What makes a good animation here

- Show the idea behind the slide. Use its words${notes && p.notes?.trim() ? ", the speaker notes" : ""} and its steps now as clues to what the lecturer meant, but don't keep those steps if a better animation tells the idea more clearly.
- Keep it calm and professional. This is a university video, not a cartoon. Move a few pieces well, and leave most of them still.
- Things should move the way they would in the world: falling things speed up and fall straight down, light things drift, and landings settle.
- Aim for 4 to 10 seconds in all. The times will be lined up with the voice-over later, so get the order and the gaps between steps right rather than exact seconds.

## The rules

- Use the pieces and moves listed here. Don't change any words, or add effects that aren't on the list. If it helps the slide, you may add simple shapes and change colours, as below.
- Places are in pixels on a ${W} × ${H} frame, x from the left edge and y from the top, and give a piece's **centre**. A place can also be next to another piece by its name: \`{"onto": "name"}\` (sitting on top of it), \`{"above": "name"}\`, \`{"below": "name"}\`, \`{"leftOf": "name"}\`, \`{"rightOf": "name"}\` or \`{"inPlaceOf": "name"}\`. Prefer these to points: they still work if the layout changes.
- Every piece is on screen from the start, unless its first step brings it in. Put pieces that shouldn't be in the animation at all in \`"leaveOut"\`.
- You may change the layout before anything moves, in \`"layout"\`: a piece's new centre, and optionally its size (\`"scale"\`, 1 as now). Pieces in a group (a tile, its icon and its words) belong together: move a whole group with \`{ "group": "item-2", "x": 960, "y": 300 }\` (the group's centre, and \`"scale"\` if you like), which keeps its pieces together. To change a slide's arrangement (a row into a column, say), move the groups. For example, move one piece under another so something can fall straight onto it. Only do this when the animation needs it.
- To turn one piece into another in the same spot, fade the first out and the second in at the same time.
- You may add simple shapes in \`"add"\`: a panel behind the content, a highlight box, an arrow. Each has a \`"name"\` (to use in steps), a \`"shape"\` (${ADD_SHAPES.join(", ")}), its centre \`"x"\`, \`"y"\` and size \`"w"\`, \`"h"\` in pixels, a \`"colour"\`, and optionally \`"shadow": true\` (a soft drop shadow) and \`"behind": true\` (behind every other piece; otherwise in front). Give it steps like any piece, or it's there from the start. Keep to the brand colours: ${brandColours(p)}.
- You may change colours in \`"colours"\`: \`{ "piece": "name", "colour": "#1C1E21" }\` draws a picture all in one colour (for icons and cut-outs; "white" and "black" work too, and "own" puts its own colours back), or fills a shape with it. \`"outline"\` and \`"words"\` set a shape's outline and the colour of its words, and \`"colour"\` on words sets theirs. Words are white on the brand colours (black on White), so if you put words on a light shape, give them a dark colour here or they won't show. \`"shadow": true\` or \`false\` gives a piece a shadow or takes it away.
- If you want something these moves can't do (a squash as something lands, a glow on part of a piece, a piece changing shape), say so in \`"wishes"\` rather than faking it. It helps decide what to add.

## The moves

Every step has \`"piece"\` (a name), \`"at"\` (seconds from the start) and \`"move"\`. \`"seconds"\` (how long it takes) is optional; each move has a sensible length, and a fall's comes from how far it drops.

Words with several lines (a list, say; the pieces table says how many) can come in, go or be emphasised one line at a time, as PowerPoint's By paragraph does: add \`"byLine": true\` to an entrance, an exit or an emphasis on them, and \`"lineGap"\` (seconds between one line and the next, ${LINE_GAP} if not given). \`"at"\` is when the first line starts. The words stay in their place while their lines come and go.

${moves}

## The answer format

An example for a different slide:

\`\`\`json
{
  "idea": "The arrow points the way, then the result arrives.",
  "length": 6,
  "layout": [{ "piece": "box-2", "x": 1400, "y": 700 }],
  "steps": [
    { "piece": "arrow", "at": 0.5, "move": "grow-in", "from": "left", "seconds": 0.8 },
    { "piece": "box-2", "at": 1.6, "move": "glide-in", "from": { "below": "arrow" } },
    { "piece": "box-2", "at": 2.6, "move": "pulse" }
  ],
  "add": [{ "name": "panel", "shape": "roundRect", "x": 960, "y": 560, "w": 1700, "h": 760, "colour": "#FFFFFF", "shadow": true, "behind": true }],
  "colours": [{ "piece": "arrow", "colour": "#1C1E21" }],
  "leaveOut": [],
  "wishes": []
}
\`\`\`

## This slide

**Pieces**, back to front:

| Piece | What it is | Centre (x, y) | Size (w × h) | Now |
|---|---|---|---|---|
${rows}

**Its steps now**${current.length ? "" : ": none, everything is simply there"}:
${current.length ? `\n\`\`\`json\n[\n${current.map((s) => `  ${JSON.stringify(s)}`).join(",\n")}\n]\n\`\`\`\n` : ""}${words}`;
};

// Shapes the plan can add, and the colours to keep to.
const ADD_SHAPES = ["rect", "roundRect", "ellipse", "rightArrow", "leftArrow", "upArrow", "downArrow", "chevron", "triangle", "diamond"];
const brandColours = (p: RebuiltProps) => {
  const pal = paletteById("brand").colours;
  return (
    [...activeColours().filter((c) => pal.includes(c.hex)).map((c) => `${c.name} ${c.hex}`), "white #FFFFFF", `black ${darkInk()}`].join(", ") +
    (p.backdrop === "footage" ? " (it goes over video footage, with no background)" : ` (the background is ${colourById(p.colour).name}, so don't use that for something on it)`)
  );
};

// ---- The labelled picture ----

const FOOTAGE_GREY = "#6b6f76";

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((done) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = src;
  });

/** The layout as it is, with each piece outlined and labelled by name, as a PNG. */
export const labelledPicture = async (p: RebuiltProps): Promise<Blob> => {
  W = frameWidth(p);
  const panel = p.layout === "panel";
  const S = 1600 / Math.max(W, H);
  const pieces = p.pieces ?? [];
  // Pieces that come in later also go in a strip under the slide, on their own: one may sit
  // right on top of another (a head with a bulb over the head with gears).
  const strip = pieces.filter((q) => comesInLater(p, q));
  const STRIP = strip.length ? 280 : 0; // at 1080p
  const c = document.createElement("canvas");
  c.width = Math.round(W * S);
  c.height = Math.round((H + STRIP) * S);
  const g = c.getContext("2d")!;
  g.scale(S, S);
  g.fillStyle = "#1d2027";
  g.fillRect(0, 0, W, H + STRIP);
  // Over footage there's no background: a mid grey stands in for the video.
  const behind = !panel && p.backdrop === "footage" ? FOOTAGE_GREY : colourById(p.colour).hex;
  g.fillStyle = behind;
  g.fillRect(0, 0, W, H);
  if ((panel || p.backdrop !== "footage") && p.backgroundStyle !== "solid") {
    const bgUrl = bgImageUrl("", p.colour, p.backgroundStyle);
    const bg = bgUrl ? await loadImage(bgUrl) : null;
    if (bg) g.drawImage(bg, W - 1920, 0, 1920, H);
  }
  const later = (q: Piece) => comesInLater(p, q);
  const capOf = sharedSizes(pieces, 1, p.textScale ?? 1, p.colour);
  const ink = inkOf(p.colour);
  const drawPiece = async (q: Piece, x: number, y: number, w: number, h: number, alpha: number) => {
    g.save();
    g.globalAlpha = alpha;
    if (q.rot) {
      g.translate(x + w / 2, y + h / 2);
      g.rotate((q.rot * Math.PI) / 180);
      g.translate(-(x + w / 2), -(y + h / 2));
    }
    if (q.shadow && q.kind !== "text") {
      g.shadowColor = "rgba(0,0,0,0.38)";
      g.shadowBlur = 18;
      g.shadowOffsetY = 10;
    }
    if (q.kind === "picture" && q.src) {
      // The brand's logo: its file for the colour, cut to its drawn area.
      const logo = isBrandLogoSrc(q.src) ? brandLogoView(q.src, onWhite(p.colour)) : null;
      const loaded = await loadImage(logo?.url ?? q.src);
      // In one colour: drawn onto a canvas of its own, then filled with the colour where it's drawn.
      const tint = pieceTint(q, p.colour);
      let img: CanvasImageSource | null = loaded;
      if (loaded && tint) {
        const c = document.createElement("canvas");
        c.width = Math.max(1, loaded.naturalWidth || 200);
        c.height = Math.max(1, loaded.naturalHeight || 200);
        const cg = c.getContext("2d")!;
        cg.drawImage(loaded, 0, 0, c.width, c.height);
        cg.globalCompositeOperation = "source-in";
        cg.fillStyle = tint;
        cg.fillRect(0, 0, c.width, c.height);
        img = c;
      }
      if (img && loaded) {
        if (q.flip) {
          g.translate(x + w, y);
          g.scale(-1, 1);
          g.translate(-x, -y);
        }
        const k = logo?.crop ?? q.crop;
        if (k && loaded.naturalWidth) {
          const nw = img === loaded ? loaded.naturalWidth : (img as HTMLCanvasElement).width;
          const nh = img === loaded ? loaded.naturalHeight : (img as HTMLCanvasElement).height;
          g.drawImage(img, k.l * nw, k.t * nh, nw * (1 - k.l - k.r), nh * (1 - k.t - k.b), x, y, w, h);
        } else g.drawImage(img, x, y, w, h);
      }
    } else if (q.kind === "shape") {
      // As the export draws it: the outline inside the box, then the words inside that.
      const lw = q.line ? Math.max(0.5, (q.lineW ?? 2)) : 0;
      g.save();
      if (q.flip) {
        g.translate(x + w, y);
        g.scale(-1, 1);
        g.translate(-x, -y);
      }
      g.translate(x + lw / 2, y + lw / 2);
      const path = new Path2D(shapePath(q.shape, Math.max(1, w - lw), Math.max(1, h - lw), q.adj, q.path));
      if (q.fill) {
        g.fillStyle = q.fill;
        g.fill(path);
      }
      if (q.line) {
        g.strokeStyle = q.line;
        g.lineWidth = lw;
        g.lineJoin = "round";
        g.stroke(path);
      }
      g.restore();
      if (q.text?.trim()) {
        const padX = Math.min(w * 0.15, 14);
        const padY = Math.min(h * 0.15, 8);
        const k = wordsInset(q.shape, w, h, q.adj);
        const [l, r] = q.flip ? [k.r, k.l] : [k.l, k.r];
        drawWords(q, x + l + padX, y + k.t + padY, w - l - r - 2 * padX, h - k.t - k.b - 2 * padY, q.textColour ?? ink, q.anchor ?? "middle");
      }
    } else if (q.kind === "text") drawWords(q, x, y, w, h, q.textColour ?? ink, "top");
    g.restore();
  };
  function drawWords(q: Piece, x: number, y: number, w: number, h: number, colour: string, anchor: "top" | "middle" | "bottom") {
    {
      const paras = (q.text ?? "").split("\n");
      const size = pieceText(q, w, h, 1, p.textScale ?? 1, p.colour, capOf(q)).size;
      g.fillStyle = colour;
      g.font = `${q.bold ? 700 : 400} ${size}px "Source Sans 3", Arial, sans-serif`;
      g.textBaseline = "top";
      g.textAlign = q.align === "center" ? "center" : q.align === "right" ? "right" : "left";
      const tx = q.align === "center" ? x + w / 2 : q.align === "right" ? x + w : x;
      const lines = paras.flatMap((t, i) => wrapText(t, w, size).map((l, j) => ({ l, gap: i > 0 && j === 0 })));
      const tall = lines.length * size * 1.15 + lines.filter((x) => x.gap).length * size * 0.3;
      let ty = anchor === "middle" ? y + (h - tall) / 2 : anchor === "bottom" ? y + h - tall : y;
      for (const { l, gap } of lines) {
        if (gap) ty += size * 0.3;
        g.fillText(l, tx, ty);
        ty += size * 1.15;
      }
    }
  }
  for (const q of pieces) await drawPiece(q, q.x * W, q.y * H, q.w * W, q.h * H, later(q) ? 0.35 : 1);
  // The strip: each piece that comes in later, on the background colour, with its name.
  if (strip.length) {
    let sx = 20;
    const cell = STRIP - 100;
    for (const q of strip) {
      const aspect = (q.w * W) / (q.h * H);
      const w = Math.min(cell * aspect, 420);
      const h = w / aspect;
      g.fillStyle = behind;
      g.fillRect(sx - 10, H + 10, w + 20, cell + 20);
      await drawPiece(q, sx, H + 20 + (cell - h) / 2, w, h, 1);
      g.fillStyle = "#fff";
      g.font = `700 24px -apple-system, Helvetica, Arial, sans-serif`;
      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      g.fillText(`${q.name} (comes in later)`, sx - 10, H + STRIP - 30, Math.max(w + 20, 300));
      sx += Math.max(w, 300) + 40;
      if (sx > W - 100) break;
    }
  }
  // Outlines and names, on top of everything. Big pieces (a tree) get their name at the bottom
  // and no outline, so they don't hide the rest; names that would overlap move down.
  const red = "#d81b3c";
  const tags: { x: number; y: number; w: number; h: number }[] = [];
  g.font = `700 26px -apple-system, Helvetica, Arial, sans-serif`;
  g.textBaseline = "middle";
  g.textAlign = "left";
  for (const q of [...pieces].reverse()) {
    const x = q.x * W;
    const y = q.y * H;
    const w = q.w * W;
    const h = q.h * H;
    const big = q.w * q.h > 0.12;
    if (!big) {
      g.save();
      g.strokeStyle = red;
      g.lineWidth = 2;
      g.setLineDash([8, 6]);
      g.strokeRect(x, y, w, h);
      g.restore();
    }
    const d = q.drawn ?? { l: 0, t: 0, w: 1, h: 1 };
    const label = q.name + (later(q) ? " (comes in later)" : "");
    const tw = g.measureText(label).width + 16;
    const th = 34;
    const tx = Math.min(W - tw - 4, Math.max(4, x + w / 2 - tw / 2));
    let ty = big ? y + (d.t + d.h) * h - th - 8 : y + h / 2 - th / 2;
    ty = Math.min(H - th - 4, Math.max(4, ty));
    const hits = (r: { x: number; y: number; w: number; h: number }) => tags.some((o) => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h);
    for (let n = 0; n < 12 && hits({ x: tx, y: ty, w: tw, h: th }); n++) ty += th + 4;
    tags.push({ x: tx, y: ty, w: tw, h: th });
    g.fillStyle = red;
    g.beginPath();
    g.roundRect(tx, ty, tw, th, 6);
    g.fill();
    g.fillStyle = "#fff";
    g.fillText(label, tx + 8, ty + th / 2 + 1);
  }
  return new Promise((done) => c.toBlob((b) => done(b!), "image/png"));
};

// ---- Reading the answer ----

export type LayoutChange = {
  piece: string;
  name: string;
  x?: number;
  y?: number;
  scale?: number;
  text: string;
  members?: { piece: string; x: number; y: number; scale: number }[]; // a whole group: each piece's new centre
};
/** A shape the plan adds, in front of or behind everything. */
export type AddShape = { piece: Piece; behind: boolean; text: string };
/** A colour (or shadow) change for a piece. */
export type Recolour = { piece: string; name: string; patch: Partial<Piece>; text: string };
export type ReadPlan = {
  idea: string;
  length: number | null;
  steps: Step[];
  layout: LayoutChange[];
  add: AddShape[];
  colours: Recolour[];
  leaveOut: { piece: string; name: string }[];
  wishes: string[];
  problems: string[];
};

/** The JSON in a chatbot's answer: in a code block, or from the first { to the last }. */
export const jsonIn = (text: string): unknown => {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1]).find((b) => b.trim().startsWith("{"));
  const raw = fenced ?? text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  if (!raw.trim()) throw new Error("there's no plan (JSON in { }) in it");
  try {
    return JSON.parse(raw);
  } catch {
    // Chatbots sometimes leave trailing commas, comments or curly quotes.
    const tidied = raw
      .replace(/[“”]/g, '"')
      .replace(/\/\/[^\n"]*$/gm, "")
      .replace(/,\s*([}\]])/g, "$1");
    return JSON.parse(tidied);
  }
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/** A chatbot's answer → steps and layout changes for this slide, and what's wrong with it. */
export const readPlan = (text: string, p: RebuiltProps): ReadPlan => {
  W = frameWidth(p);
  const pieces = p.pieces ?? [];
  const out: ReadPlan = { idea: "", length: null, steps: [], layout: [], add: [], colours: [], leaveOut: [], wishes: [], problems: [] };
  let plan: Record<string, unknown>;
  try {
    const v = jsonIn(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("the plan isn't a { } object");
    plan = v as Record<string, unknown>;
  } catch (e) {
    out.problems.push(`The plan couldn't be read: ${(e as Error).message}. Answer with the plan as JSON in one code block.`);
    return out;
  }
  // Shapes the plan adds can be named in its steps, so they're known before the steps are read.
  const known: Piece[] = [...pieces];
  const names = () => known.map((q) => q.name).join(", ");
  const pieceNamed = (v: unknown) => (typeof v === "string" ? known.find((q) => q.name.toLowerCase() === v.trim().toLowerCase()) : undefined);
  /** A colour from the plan: a hex code, "white" or "black" (or "own", where `own` allows it). */
  const colourWord = (v: unknown, label: string, own: boolean): string | null | undefined => {
    if (v === undefined) return undefined;
    const w = String(v).trim().toLowerCase();
    if (own && (w === "own" || w === "none" || w === "original")) return null;
    if (w === "white") return "#FFFFFF";
    if (w === "black") return darkInk();
    const hex = normaliseHex(String(v));
    if (hex) return hex;
    out.problems.push(`${label}: "${String(v)}" isn't a colour. Use a hex code like "#1B6B93", "white" or "black".`);
    return undefined;
  };

  /** A place from the plan: a side, a point, or next to a piece. */
  const place = (v: unknown, label: string, sides: boolean, self: Piece): Step["from"] | null => {
    if (v === undefined || v === null) return null;
    if (typeof v === "string") {
      const side = v.trim().toLowerCase().replace(/\s+/g, "-");
      if (sides && (SIDES as string[]).includes(side)) return side as Side;
      if (side === "centre" || side === "center") return "centre";
      const q = pieceNamed(v);
      if (q && q.id !== self.id) return { piece: q.id, where: "onto" };
      out.problems.push(`${label}: "${v}" isn't ${sides ? "a side or corner, " : ""}a point or a piece's name.`);
      return null;
    }
    if (Array.isArray(v)) {
      const x = num(v[0]);
      const y = num(v[1]);
      if (x === null || y === null) return out.problems.push(`${label}: a point is two numbers, [x, y].`), null;
      if (x < -600 || x > W + 600 || y < -600 || y > H + 600) return out.problems.push(`${label}: [${x}, ${y}] is far off the ${W} × ${H} frame.`), null;
      return { x: Math.round((x / W) * 1000) / 1000, y: Math.round((y / H) * 1000) / 1000 };
    }
    if (typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (num(o.x) !== null && num(o.y) !== null) return place([o.x, o.y], label, sides, self);
      for (const [word, w] of WHERE_WORDS) {
        const key = Object.keys(o).find((k) => k.toLowerCase() === word.toLowerCase());
        if (!key) continue;
        const q = pieceNamed(o[key]);
        if (!q) return out.problems.push(`${label}: there's no piece called "${String(o[key])}". The pieces are: ${names()}.`), null;
        if (q.id === self.id) return out.problems.push(`${label}: a piece can't be placed next to itself.`), null;
        return { piece: q.id, where: w } as Target;
      }
      if (typeof o.piece === "string") return place({ [o.where === "same" ? "inPlaceOf" : String(o.where ?? "onto")]: o.piece }, label, sides, self);
    }
    out.problems.push(`${label}: that place isn't one the app knows. Use a side, [x, y], or {"onto": "name"} and the like.`);
    return null;
  };

  out.idea = typeof plan.idea === "string" ? plan.idea : "";
  out.length = num(plan.length);
  out.wishes = Array.isArray(plan.wishes) ? plan.wishes.filter((w): w is string => typeof w === "string" && !!w.trim()) : [];

  for (const [i, v] of (Array.isArray(plan.add) ? plan.add : []).entries()) {
    const o = (v ?? {}) as Record<string, unknown>;
    const name = String(o.name ?? "").trim().replace(/\s+/g, "-");
    const tag = `add ${i + 1}${name ? ` (${name})` : ""}`;
    const shape = String(o.shape ?? "rect").trim();
    const x = num(o.x);
    const y = num(o.y);
    const w = num(o.w);
    const h = num(o.h);
    if (!name) {
      out.problems.push(`${tag}: give it a "name", to use in steps.`);
      continue;
    }
    if (pieceNamed(name)) {
      out.problems.push(`${tag}: there's already a piece called "${name}".`);
      continue;
    }
    if (!ADD_SHAPES.includes(shape)) {
      out.problems.push(`${tag}: "${shape}" isn't one of the shapes: ${ADD_SHAPES.join(", ")}.`);
      continue;
    }
    if (x === null || y === null || w === null || h === null || w <= 0 || h <= 0) {
      out.problems.push(`${tag}: give its centre "x", "y" and its size "w", "h" in pixels.`);
      continue;
    }
    const fill = colourWord(o.colour ?? "#FFFFFF", `${tag} colour`, false);
    if (fill === undefined) continue;
    const piece: Piece = {
      id: newId(),
      name,
      kind: "shape",
      shape: shape as Piece["shape"],
      fill,
      line: null,
      x: (x - w / 2) / W,
      y: (y - h / 2) / H,
      w: w / W,
      h: h / H,
      ...(o.shadow === true ? { shadow: true } : {}),
    };
    const behind = o.behind === true;
    known.push(piece);
    out.add.push({ piece, behind, text: `Add ${name}: a ${shape === "roundRect" ? "rounded box" : shape === "rect" ? "box" : shape} in ${fill}${piece.shadow ? " with a shadow" : ""}, ${behind ? "behind everything" : "in front"}` });
  }

  for (const [i, v] of (Array.isArray(plan.colours) ? plan.colours : []).entries()) {
    const o = (v ?? {}) as Record<string, unknown>;
    const q = pieceNamed(o.piece);
    const tag = `colours ${i + 1}`;
    if (!q) {
      out.problems.push(`${tag}: there's no piece called "${String(o.piece)}". The pieces are: ${names()}.`);
      continue;
    }
    const patch: Partial<Piece> = {};
    const said: string[] = [];
    if (q.kind === "picture") {
      const c = colourWord(o.colour, `${tag} (${q.name}) colour`, true);
      if (c !== undefined) {
        patch.tint = c;
        patch.ink = false;
        said.push(c ? `draw it in ${c}` : "its own colours");
      }
    } else if (q.kind === "shape") {
      const fill = colourWord(o.colour, `${tag} (${q.name}) colour`, true);
      const line = colourWord(o.outline, `${tag} (${q.name}) outline`, true);
      const words = colourWord(o.words, `${tag} (${q.name}) words`, false);
      if (fill !== undefined) (patch.fill = fill), said.push(fill ? `fill it with ${fill}` : "no fill");
      if (line !== undefined) {
        patch.line = line;
        if (line && !q.lineW) patch.lineW = 2;
        said.push(line ? `outline in ${line}` : "no outline");
      }
      if (words !== undefined && words) (patch.textColour = words), said.push(`words in ${words}`);
    } else if (o.colour !== undefined) {
      // Words: "own" is the graphic's own (white on the colours, black on White).
      const c = colourWord(o.colour, `${tag} (${q.name}) colour`, true);
      if (c !== undefined) (patch.textColour = c ?? undefined), said.push(c ? `words in ${c}` : "words in the graphic's colour");
    }
    if (o.shadow === true || o.shadow === false) {
      if (q.kind === "text") out.problems.push(`${tag} (${q.name}): words don't take a shadow.`);
      else (patch.shadow = o.shadow), said.push(o.shadow ? "a shadow" : "no shadow");
    }
    if (said.length) {
      const added = out.add.find((a) => a.piece.id === q.id);
      if (added) Object.assign(added.piece, patch);
      else out.colours.push({ piece: q.id, name: q.name, patch, text: `${q.name}: ${said.join(", ")}` });
    }
  }

  for (const v of Array.isArray(plan.leaveOut) ? plan.leaveOut : []) {
    const q = pieceNamed(v);
    if (q) out.leaveOut.push({ piece: q.id, name: q.name });
    else out.problems.push(`leaveOut: there's no piece called "${String(v)}". The pieces are: ${names()}.`);
  }

  for (const [i, v] of (Array.isArray(plan.layout) ? plan.layout : []).entries()) {
    const o = (v ?? {}) as Record<string, unknown>;
    if (o.group !== undefined) {
      // A whole group: its pieces keep their places to each other, about the group's centre.
      const link = String(o.group).trim();
      const members = known.filter((q) => q.link && q.link.toLowerCase() === link.toLowerCase());
      if (!members.length) {
        const groups = [...new Set(known.map((q) => q.link).filter(Boolean))];
        out.problems.push(`layout ${i + 1}: there's no group called "${link}".${groups.length ? ` The groups are: ${groups.join(", ")}.` : " This slide has no groups."}`);
        continue;
      }
      const x = num(o.x);
      const y = num(o.y);
      const scale = num(o.scale) ?? 1;
      if (x === null || y === null) {
        out.problems.push(`layout ${i + 1} (${link}): give the group's new centre as "x" and "y".`);
        continue;
      }
      const l = Math.min(...members.map((q) => q.x));
      const t = Math.min(...members.map((q) => q.y));
      const gx = (l + Math.max(...members.map((q) => q.x + q.w))) / 2;
      const gy = (t + Math.max(...members.map((q) => q.y + q.h))) / 2;
      const nx = x / W;
      const ny = y / H;
      out.layout.push({
        piece: members[0].id,
        name: link,
        text: `${link} (${members.length} pieces): move it to ${Math.round(x)}, ${Math.round(y)}${scale !== 1 ? ` at ${Math.round(scale * 100)}%` : ""}`,
        members: members.map((q) => ({ piece: q.id, x: nx + (q.x + q.w / 2 - gx) * scale, y: ny + (q.y + q.h / 2 - gy) * scale, scale })),
      });
      continue;
    }
    const q = pieceNamed(o.piece);
    if (!q) {
      out.problems.push(`layout ${i + 1}: there's no piece called "${String(o.piece)}". The pieces are: ${names()}.`);
      continue;
    }
    const x = num(o.x);
    const y = num(o.y);
    const scale = num(o.scale);
    if ((x === null) !== (y === null)) out.problems.push(`layout ${i + 1} (${q.name}): give both "x" and "y" for its new centre.`);
    if (scale !== null && (scale < 0.1 || scale > 5)) out.problems.push(`layout ${i + 1} (${q.name}): a scale of ${scale} is too far; keep it between 0.1 and 5.`);
    const parts = [x !== null && y !== null ? `move it to ${Math.round(x)}, ${Math.round(y)}` : "", scale !== null && scale !== 1 ? `make it ${Math.round(scale * 100)}% of its size` : ""].filter(Boolean);
    if (parts.length) out.layout.push({ piece: q.id, name: q.name, ...(x !== null && y !== null ? { x: x / W, y: y / H } : {}), ...(scale !== null ? { scale } : {}), text: `${q.name}: ${parts.join(" and ")}` });
  }

  if (!Array.isArray(plan.steps)) out.problems.push('The plan has no "steps" list.');
  for (const [i, v] of (Array.isArray(plan.steps) ? plan.steps : []).entries()) {
    const o = (v ?? {}) as Record<string, unknown>;
    const label = `step ${i + 1}`;
    const q = pieceNamed(o.piece);
    if (!q) {
      out.problems.push(`${label}: there's no piece called "${String(o.piece)}". The pieces are: ${names()}.`);
      continue;
    }
    const moveWord = String(o.move ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-");
    const move = (MOVE_IDS as string[]).includes(moveWord) ? (moveWord as MoveId) : MOVE_IDS.find((id) => MOVES[id].label.toLowerCase().replace(/\s+/g, "-") === moveWord);
    const tag = `${label} (${q.name})`;
    if (!move) {
      out.problems.push(`${tag}: "${String(o.move)}" isn't one of the moves.`);
      continue;
    }
    const at = num(o.at);
    if (at === null || at < 0) {
      out.problems.push(`${tag}: "at" should be the seconds from the start, 0 or more.`);
      continue;
    }
    const step: Step = { id: newId(), piece: q.id, move, at: Math.round(at * 100) / 100 };
    const seconds = num(o.seconds);
    if (o.seconds !== undefined && (seconds === null || seconds < 0)) out.problems.push(`${tag}: "seconds" should be a number, 0 or more.`);
    else if (seconds !== null) step.seconds = seconds;
    const inPlace = ["appear", "fade-in", "pop-in", "grow-in"].includes(move);
    if (inPlace && o.place !== undefined) {
      const pl = place(o.place, `${tag} place`, false, q);
      if (pl && typeof pl === "object") step.from = pl;
    }
    if (move === "grow-in" && o.from !== undefined && !step.from) {
      const edge = String(o.from).toLowerCase();
      if (["bottom", "top", "left", "right", "centre", "center"].includes(edge)) step.from = (edge === "center" ? "centre" : edge) as Step["from"];
      else out.problems.push(`${tag}: grow-in grows from "bottom", "top", "left", "right" or "centre".`);
    }
    if (move === "fly-in" || move === "drop-in" || move === "glide-in") {
      const pl = place(o.from, `${tag} from`, move === "fly-in", q);
      if (pl) step.from = pl;
    }
    if (move === "move" || move === "fall") {
      if (o.to === undefined) out.problems.push(`${tag}: a ${move} needs "to", where it goes.`);
      const pl = place(o.to, `${tag} to`, false, q);
      if (pl && typeof pl === "object") step.to = pl as Target;
      else if (o.to !== undefined && pl) out.problems.push(`${tag}: a ${move} goes to a point or next to a piece, not a side.`);
      if (!step.to) continue;
    }
    if (move === "shrink-out" && o.to !== undefined) {
      const edge = String(o.to).toLowerCase();
      if (["bottom", "top", "left", "right", "centre", "center"].includes(edge)) step.to = (edge === "center" ? "centre" : edge) as Step["to"];
      else out.problems.push(`${tag}: shrink-out shrinks into "bottom", "top", "left", "right" or "centre".`);
    }
    if (move === "fly-out") {
      const side = String(o.to ?? "bottom").trim().toLowerCase().replace(/\s+/g, "-");
      if ((SIDES as string[]).includes(side)) step.to = side as Side;
      else out.problems.push(`${tag}: fly-out leaves by a side or corner ("left", "top-right"…).`);
    }
    if (o.path !== undefined) {
      if (o.path === "arc" || o.path === "straight") step.path = o.path;
      else out.problems.push(`${tag}: "path" is "straight" or "arc".`);
    }
    if (o.bounce !== undefined) {
      if (["none", "small", "big"].includes(String(o.bounce))) step.bounce = o.bounce as Step["bounce"];
      else out.problems.push(`${tag}: "bounce" is "none", "small" or "big".`);
    }
    const turns = num(o.turns);
    if (turns !== null) step.turns = turns;
    const scale = num(o.scale);
    if (scale !== null) step.scale = Math.min(5, Math.max(0.1, scale));
    if (o.byLine === true) {
      if (canGoByLine(q, move)) step.byLine = true;
      else out.problems.push(`${tag}: "byLine" is for an entrance, an exit or an emphasis on words with several lines.`);
    }
    const lineGap = num(o.lineGap);
    if (o.lineGap !== undefined && (lineGap === null || lineGap < 0)) out.problems.push(`${tag}: "lineGap" should be a number of seconds, 0 or more.`);
    else if (lineGap !== null && step.byLine) step.lineGap = lineGap;
    out.steps.push(step);
  }
  return out;
};

/** What to paste back to the chatbot when some of its plan couldn't be used. */
export const problemsForChatbot = (r: ReadPlan) =>
  `Some of your plan couldn't be used. Please fix these and send the whole plan again, as JSON in one code block:\n\n${r.problems.map((x) => `- ${x}`).join("\n")}`;

/** The plan put into the slide: its steps (replacing the old), the layout changes ticked, the pieces left out. */
export const applyPlan = (
  p: RebuiltProps,
  r: ReadPlan,
  take: { layout: boolean[]; leaveOut: boolean[]; add?: boolean[]; colours?: boolean[] },
): Partial<RebuiltProps> => {
  // Shapes not taken are gone too, with their steps.
  const notAdded = r.add.filter((_, i) => !(take.add?.[i] ?? true)).map((a) => a.piece.id);
  const gone = new Set([...r.leaveOut.filter((_, i) => take.leaveOut[i]).map((l) => l.piece), ...notAdded]);
  const added = r.add.filter((a) => !gone.has(a.piece.id));
  const recolour = r.colours.filter((_, i) => take.colours?.[i] ?? true);
  const pieces = [...added.filter((a) => a.behind).map((a) => a.piece), ...(p.pieces ?? []), ...added.filter((a) => !a.behind).map((a) => a.piece)]
    .filter((q) => !gone.has(q.id))
    .map((q) => {
      let next = q;
      r.layout.forEach((l, i) => {
        if (!take.layout[i]) return;
        const m = l.members?.find((x) => x.piece === q.id);
        if (m) {
          const w = next.w * m.scale;
          const h = next.h * m.scale;
          next = { ...next, x: m.x - w / 2, y: m.y - h / 2, w, h };
          return;
        }
        if (l.members || l.piece !== q.id) return;
        const s = l.scale ?? 1;
        const w = next.w * s;
        const h = next.h * s;
        const cx = l.x ?? next.x + next.w / 2;
        const cy = l.y ?? next.y + next.h / 2;
        next = { ...next, x: cx - w / 2, y: cy - h / 2, w, h };
      });
      for (const c of recolour) if (c.piece === q.id) next = { ...next, ...c.patch };
      return next;
    });
  const steps = r.steps.filter((s) => !gone.has(s.piece) && !(s.to && typeof s.to === "object" && "piece" in s.to && gone.has(s.to.piece)));
  return { pieces, steps, itemTimes: {} };
};
