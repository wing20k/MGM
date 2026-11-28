// A reveal's cover, matched to the picture under it (shared by the callout editor and the Extras tab).

/**
 * Fits a reveal to the slide. Its cover is the most common colour in a thin
 * ring just outside it: the surface it sits on (white around a card, or the
 * card's grey for a box drawn inside one). Then any edge that cuts through
 * content is nudged outward until it's clear, so no sliver peeks out; an edge
 * that can't be cleared nearby stays where it was drawn.
 */
export const fitReveal = (img: HTMLImageElement, c: { x: number; y: number; w: number; h: number }): { cover?: string; x?: number; y?: number; w?: number; h?: number } => {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  if (!W || !H) return {};
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, W, H).data;
  const at = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return [px[i], px[i + 1], px[i + 2]];
  };
  let x0 = Math.max(0, Math.round(c.x * W));
  let y0 = Math.max(0, Math.round(c.y * H));
  let x1 = Math.min(W - 1, Math.round((c.x + c.w) * W) - 1);
  let y1 = Math.min(H - 1, Math.round((c.y + c.h) * H) - 1);

  // Cover colour: the most common colour in a ring just outside the area.
  const ring = Math.max(2, Math.round(W * 0.006));
  const rx0 = Math.max(0, x0 - ring);
  const ry0 = Math.max(0, y0 - ring);
  const rx1 = Math.min(W - 1, x1 + ring);
  const ry1 = Math.min(H - 1, y1 + ring);
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  const add = (x: number, y: number) => {
    const [r, g, b] = at(x, y);
    const key = (r << 16) | (g << 8) | b; // exact: slides render cleanly from PDF
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    buckets.set(key, { n: e.n + 1, r: e.r + r, g: e.g + g, b: e.b + b });
  };
  for (let x = rx0; x <= rx1; x++) (add(x, ry0), add(x, ry1));
  for (let y = ry0; y <= ry1; y++) (add(rx0, y), add(rx1, y));
  const top = [...buckets.values()].sort((a, b) => b.n - a.n)[0];
  if (!top) return {};
  const cover = [top.r / top.n, top.g / top.n, top.b / top.n];
  const hex = `#${cover.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

  // An edge is clear when (almost) all of it is the cover colour.
  // Strict, so even a pale card on white counts as content.
  const off = (x: number, y: number) => at(x, y).some((v, k) => Math.abs(v - cover[k]) > 6);
  const rowClear = (y: number) => {
    let n = 0;
    for (let x = x0; x <= x1; x++) n += off(x, y) ? 1 : 0;
    return n <= (x1 - x0) * 0.01;
  };
  const colClear = (x: number) => {
    let n = 0;
    for (let y = y0; y <= y1; y++) n += off(x, y) ? 1 : 0;
    return n <= (y1 - y0) * 0.01;
  };
  const reach = Math.round(Math.max(W, H) * 0.035);
  // Moves one edge until it's clear: outward first (to cover all of what it
  // cuts through), else inward (it was overlapping a neighbour), else leaves it.
  const push = (start: number, dir: number, other: number, limit: number, clear: (v: number) => boolean) => {
    for (let v = start, k = 0; k <= reach && v >= 0 && v <= limit; v += dir, k++) if (clear(v)) return v;
    for (let v = start - dir, k = 1; k <= reach && (v - other) * dir > 0; v -= dir, k++) if (clear(v)) return v;
    return start;
  };
  y0 = push(y0, -1, y1, H - 1, rowClear);
  y1 = push(y1, 1, y0, H - 1, rowClear);
  x0 = push(x0, -1, x1, W - 1, colClear);
  x1 = push(x1, 1, x0, W - 1, colClear);
  return { cover: hex, x: x0 / W, y: y0 / H, w: (x1 + 1 - x0) / W, h: (y1 + 1 - y0) / H };
};

