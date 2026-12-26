// What words are on screen, and when (26 Dec 2026): read from the drawn page a few times a second, so it's right for every
// graphic, new ones included, without each saying so. The too quick warning uses it (tooQuick.ts). It gives everything
// there is to read; what needn't be read (a chart's scale, a quote's source) is only marked, by `data-words` where it's drawn.
// A number that counts up has its last value in `data-says`. Words in a picture or in Custom's canvas can't be read:
// `pictures` says when there are any.

/** `figure`: a chart's scale or values. `source`: who said a quote. */
export type WordRole = "figure" | "source";
export type OnScreen = {
  text: string;
  role?: WordRole;
  at: number; // when the first of it can be read, in seconds from the start of the graphic
  full: number; // when all of it can be
  until: number; // when it goes
};
export type Reading = { seconds: number; words: OnScreen[]; pictures: { src: string; at: number; until: number }[] };

/** One bit of text as it's drawn at one moment. */
export type Drawn = {
  id: number; // the same bit at each moment
  block: number; // the line, paragraph or box it's in
  parent: number; // what that's in
  text: string;
  role?: WordRole;
  shown: number; // 0 to 1
  size: number; // the letters' height
  x: number;
  y: number;
  w: number;
  h: number;
};
export type Look = { at: number; drawn: Drawn[]; pictures: string[] };

const SEEN = 0.3; // a word dimmed while another's picked out (0.32) can still be read
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/** The same letters drawn over each other (a word changing colour as its highlight wipes across) are one word, in the first one's place. */
const together = (drawn: Drawn[]): Drawn[] => {
  const out: Drawn[] = [];
  const by = new Map<string, Drawn[]>();
  for (const d of drawn) {
    const text = tidy(d.text);
    const had = by.get(text) ?? [];
    const over = had.find((o) => Math.abs(o.x - d.x) < d.size * 0.3 && Math.abs(o.y - d.y) < d.size * 0.3);
    if (over) {
      over.shown = Math.min(1, over.shown + d.shown);
      continue;
    }
    const own = { ...d };
    out.push(own);
    had.push(own);
    by.set(text, had);
  }
  return out;
};

/** Whether other words have taken a box's place (a carousel's caption), not the same ones being typed or a number counting. */
const swapped = (a: string, b: string) => a !== b && !a.startsWith(b) && !b.startsWith(a) && (/\p{L}/u.test(a) || /\p{L}/u.test(b));

const apart = (a: Drawn, b: Drawn) => Math.abs(a.y - b.y) > a.size * 0.5 || b.x - (a.x + a.w) > a.size * 0.12;

/** The box they're all in. A big quote mark among them doesn't make a line taller. */
const around = (all: Drawn[]): Drawn => {
  const size = [...all].sort((a, b) => b.text.length - a.text.length)[0].size;
  const list = all.filter((d) => Math.abs(d.size - size) < 1);
  const x = Math.min(...list.map((d) => d.x));
  const y = Math.min(...list.map((d) => d.y));
  return { ...list[0], x, y, w: Math.max(...list.map((d) => d.x + d.w)) - x, h: Math.max(...list.map((d) => d.y + d.h)) - y };
};

/** The words and their times, from the page looked at every `step` seconds. */
export const gather = (looks: Look[], seconds: number, step: number): Reading => {
  type Bit = { text: string; order: number; at: number; changed: number; last: number; box: Drawn };
  type Block = { bits: Map<number, Bit>; parent: number; role?: WordRole };
  const blocks = new Map<string, Block>();
  const turn = new Map<number, number>(); // how many times a box's words have been swapped for others
  const pictures: Reading["pictures"] = [];
  const ends = (last: number) => Math.min(seconds, last + step);
  for (const look of looks) {
    for (const src of look.pictures) {
      // One that goes and comes back is there twice.
      const had = pictures.find((p) => p.src === src && p.until > look.at - step * 0.5);
      if (had) had.until = ends(look.at);
      else pictures.push({ src, at: look.at, until: ends(look.at) });
    }
    const drawn = together(look.drawn);
    // A few words at a time: none of a box's words are left, and others are there instead.
    const now = new Map<number, Drawn[]>();
    for (const d of drawn) if (d.shown >= SEEN) now.set(d.block, [...(now.get(d.block) ?? []), d]);
    for (const [id, list] of now) {
      const had = blocks.get(`${id}/${turn.get(id) ?? 0}`)?.bits;
      const same = (d: Drawn, b: Bit) => tidy(b.text) === tidy(d.text) && Math.abs(b.box.x - d.x) < d.size && Math.abs(b.box.y - d.y) < d.size;
      if (had && !list.some((d) => had.has(d.id) || [...had.values()].some((b) => same(d, b)))) turn.set(id, (turn.get(id) ?? 0) + 1);
    }
    drawn.forEach((d, i) => {
      if (d.shown < SEEN) return;
      const was = blocks.get(`${d.block}/${turn.get(d.block) ?? 0}`)?.bits.get(d.id)?.text;
      if (was !== undefined && swapped(was, d.text)) turn.set(d.block, (turn.get(d.block) ?? 0) + 1);
      const key = `${d.block}/${turn.get(d.block) ?? 0}`;
      const block: Block = blocks.get(key) ?? { bits: new Map(), parent: d.parent, role: d.role };
      blocks.set(key, block);
      const bit = block.bits.get(d.id);
      if (!bit) block.bits.set(d.id, { text: d.text, order: i, at: look.at, changed: look.at, last: look.at, box: d });
      else {
        if (bit.text !== d.text) bit.changed = look.at;
        Object.assign(bit, { text: d.text, order: i, last: look.at, box: d });
      }
    });
  }
  type Thing = OnScreen & { box: Drawn; parent: number };
  const things = [...blocks.values()].flatMap((b): Thing[] => {
    const bits = [...b.bits.values()].sort((p, q) => p.order - q.order);
    // Words drawn apart have a space between them; a full stop after a highlighted word hasn't.
    const text = tidy(bits.map((x, i) => (i && (apart(bits[i - 1].box, x.box) || /^[-–—•◆]$/.test(tidy(bits[i - 1].text))) ? " " : "") + x.text).join(""));
    if (!text) return [];
    return [{ text, ...(b.role ? { role: b.role } : {}), at: Math.min(...bits.map((x) => x.at)), full: Math.max(...bits.map((x) => x.changed)), until: ends(Math.max(...bits.map((x) => x.last))), box: around(bits.map((x) => x.box)), parent: b.parent }];
  });
  // A paragraph wrapped into lines of its own is one thing: lines straight under each other, in the same letters, that come and go together.
  const words: Thing[] = [];
  for (const t of things) {
    const line = words.find(
      (w) =>
        w.parent === t.parent &&
        w.role === t.role &&
        Math.abs(w.box.size - t.box.size) < 1 &&
        Math.abs(w.at - t.at) < step * 1.5 &&
        Math.abs(w.full - t.full) < step * 1.5 &&
        Math.abs(w.until - t.until) < step * 1.5 &&
        !/^[-–—•*]/.test(t.text) &&
        t.box.y > w.box.y &&
        Math.abs(t.box.y - (w.box.y + w.box.h)) < t.box.size * 0.35 &&
        t.box.x < w.box.x + w.box.w &&
        w.box.x < t.box.x + t.box.w,
    );
    if (!line) {
      words.push({ ...t });
      continue;
    }
    line.text += ` ${t.text}`;
    line.at = Math.min(line.at, t.at);
    line.full = Math.max(line.full, t.full);
    line.until = Math.max(line.until, t.until);
    line.box = around([line.box, t.box]);
  }
  return { seconds, words: words.map(({ box: _b, parent: _p, ...w }) => w), pictures };
};

/** Looks at the page as it's drawn now. One for each graphic, as it keeps each bit of text's number. */
export const lookAt = (root: HTMLElement, width: number, height: number) => {
  const ids = new WeakMap<Node, number>();
  let last = 0;
  const idOf = (n: Node) => {
    if (!ids.has(n)) ids.set(n, ++last);
    return ids.get(n)!;
  };
  return (at: number): Look => {
    type Room = { o: number; l: number; t: number; r: number; b: number };
    const rooms = new Map<Element, Room>();
    // How see-through a thing is with all it's in, and what of the frame it can be seen in.
    const roomOf = (el: Element | null): Room => {
      if (!el || el === root) return { o: 1, l: 0, t: 0, r: width, b: height };
      const had = rooms.get(el);
      if (had) return had;
      const room = { ...roomOf(el.parentElement) };
      const s = getComputedStyle(el);
      room.o *= Number(s.opacity);
      const clipX = s.overflowX !== "visible";
      const clipY = s.overflowY !== "visible";
      const inset = s.clipPath.match(/^inset\((.*?)( round .*)?\)$/);
      if (clipX || clipY || inset) {
        const q = el.getBoundingClientRect();
        if (clipX) (room.l = Math.max(room.l, q.left)), (room.r = Math.min(room.r, q.right));
        if (clipY) (room.t = Math.max(room.t, q.top)), (room.b = Math.min(room.b, q.bottom));
        if (inset) {
          const [top, right = top, bottom = top, left = right] = inset[1].trim().split(/\s+/);
          const px = (v: string, of: number) => (v.endsWith("%") ? (parseFloat(v) / 100) * of : parseFloat(v) || 0);
          room.t = Math.max(room.t, q.top + px(top, q.height));
          room.r = Math.min(room.r, q.right - px(right, q.width));
          room.b = Math.min(room.b, q.bottom - px(bottom, q.height));
          room.l = Math.max(room.l, q.left + px(left, q.width));
        }
      }
      rooms.set(el, room);
      return room;
    };
    const blockOf = (el: Element): Element => {
      let b: Element = el;
      while (b !== root && b.parentElement && b.localName !== "text" && /^(inline|contents)/.test(getComputedStyle(b).display)) b = b.parentElement;
      return b;
    };
    // What its lines are listed in, past any box round just the one line.
    const listOf = (block: Element): Element => {
      let p = block.parentElement ?? root;
      while (p !== root && p.parentElement && p.childElementCount < 2) p = p.parentElement;
      return p;
    };
    const drawn: Drawn[] = [];
    const said = new Set<Element>();
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = texts.nextNode(); n; n = texts.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.nodeValue?.trim() || el.closest("style, script, title, desc, defs, [aria-hidden=true]")) continue;
      // A number that counts: its last value, once, wherever its digits are.
      const says = el.closest<HTMLElement>("[data-says]");
      if (says && said.has(says)) continue;
      if (says) said.add(says);
      const of = says ?? el;
      range.selectNodeContents(says ?? n);
      const s = getComputedStyle(of);
      const room = roomOf(of);
      let area = 0;
      let seen = 0;
      for (const q of says ? [says.getBoundingClientRect()] : range.getClientRects()) {
        area += q.width * q.height;
        seen += Math.max(0, Math.min(q.right, room.r) - Math.max(q.left, room.l)) * Math.max(0, Math.min(q.bottom, room.b) - Math.max(q.top, room.t));
      }
      const box = range.getBoundingClientRect();
      const block = blockOf(of);
      const role = of.closest<HTMLElement>("[data-words]")?.dataset.words as WordRole | undefined;
      drawn.push({
        id: idOf(says ?? n),
        block: idOf(block),
        parent: idOf(listOf(block)),
        text: says ? says.dataset.says! : n.nodeValue!,
        ...(role ? { role } : {}),
        shown: area && s.visibility !== "hidden" ? (room.o * seen) / area : 0,
        size: parseFloat(s.fontSize) || 16,
        x: box.left,
        y: box.top,
        w: box.width,
        h: box.height,
      });
    }
    const pictures = [...root.querySelectorAll("img, image, canvas, video, iframe")].flatMap((el) => {
      const q = el.getBoundingClientRect();
      const room = roomOf(el);
      const inside = Math.min(q.right, room.r) > Math.max(q.left, room.l) && Math.min(q.bottom, room.b) > Math.max(q.top, room.t);
      return inside && room.o >= SEEN && getComputedStyle(el).visibility !== "hidden" ? [el.getAttribute("src") ?? el.getAttribute("href") ?? el.localName] : [];
    });
    return { at, drawn, pictures };
  };
};
