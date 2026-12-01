// Custom code for Show me's photo wall (the end-of-year wall of 20 Nov 2026, from
// graphics/oneoffs/year-wall, redone as a Custom drawing): the photo set builds a wall, then
// flies into the year as pixels while the rest fall away. With no photo set it draws brand-
// coloured tiles, so the example shows what it does. Plain JavaScript for the sandbox: no
// backticks or ${} in it, as it's kept in a template string.
export const YEAR_WALL_CODE = String.raw`const settings = {
  text: { label: "Number (digits)", words: "2026" },
  wallFull: { label: "Wall full by", seconds: 3.2 },
  revealAt: { label: "Number starts", seconds: 4.6 },
  shineAt: { label: "Shine", seconds: 7 },
  columns: { label: "Columns (0: fit the photos)", number: 0, min: 0, max: 20 },
  numberWidth: { label: "Number width", number: 0.92, min: 0.4, max: 0.95 },
  gap: { label: "Gap", size: 6 },
  corner: { label: "Corners", size: 6 },
  edge: { label: "Light edge", size: 1.5 },
  edgeBright: { label: "Edge brightness", number: 0.45, min: 0, max: 1 },
  push: { label: "Slow push-in", number: 0.04, min: 0, max: 0.15 },
  beat: { label: "Beats per minute (0: steady)", number: 0, min: 0, max: 200 },
  firstBeat: { label: "First beat", seconds: 0.4 },
  seed: { label: "Shuffle", number: 26, min: 1, max: 999 },
};

// 3 x 5 pixel digits: each tile is one pixel.
const GLYPHS = {
  "0": ["111", "101", "101", "101", "111"], "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"], "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"], "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"], "7": ["111", "001", "001", "001", "001"],
  "8": ["111", "101", "111", "101", "111"], "9": ["111", "101", "111", "001", "111"],
};
const W0 = 1920, H0 = 1080, ASPECT = 9 / 16;
const TILE_IN = 0.5, REVEAL = 0.9, MOVE = 1.1, FALL = 0.9;

// Where everything goes, worked out from the settings and the number of photos.
function plan(s, count) {
  const n = Math.max(1, count);
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(random(s.seed * 1000 + i) * (i + 1));
    const k = order[i]; order[i] = order[j]; order[j] = k;
  }
  // The wall: 16:9 tiles, as many columns as fill the frame (a square grid fills 16:9 exactly).
  const cols = Math.round(s.columns) > 0 ? Math.round(s.columns) : Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const pw = Math.min(W0 / cols, H0 / rows / ASPECT), ph = pw * ASPECT;
  const left = (W0 - cols * pw) / 2, top = (H0 - rows * ph) / 2;
  const tiles = order.map((pic, i) => {
    const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - r * cols : cols;
    const c = i % cols;
    return { pic, wall: { x: left + (cols - inRow) * pw / 2 + c * pw, y: top + r * ph, w: pw, h: ph }, target: null, extra: false };
  });
  // When each lands: in random order across the fill, or in groups on the beats.
  const span = Math.max(0, s.wallFull - TILE_IN);
  const rank = tiles.map((_, i) => ({ i, k: random(s.seed * 7 + i * 13) })).sort((a, b) => a.k - b.k);
  rank.forEach((o, k) => {
    const f = n > 1 ? k / (n - 1) : 0;
    if (s.beat > 0) {
      const b = 60 / s.beat, beats = Math.max(1, Math.floor(span / b) + 1);
      tiles[o.i].start = Math.max(0, s.firstBeat + Math.min(beats - 1, Math.floor(f * beats)) * b - TILE_IN * 0.25);
    } else tiles[o.i].start = f * span;
  });
  // The number's cells, left to right.
  const chars = String(s.text || "").replace(/[^0-9 ]/g, "").split("");
  const gcols = Math.max(1, chars.length * 4 - 1);
  const nw = W0 * s.numberWidth, cw = nw / gcols, chh = cw * ASPECT;
  const nleft = (W0 - nw) / 2, ntop = (H0 - 5 * chh) / 2;
  const cells = [];
  chars.forEach((ch, ci) => {
    const g = GLYPHS[ch];
    if (!g) return;
    for (let c = 0; c < 3; c++) for (let r = 0; r < 5; r++) if (g[r][c] === "1") cells.push({ x: nleft + (ci * 4 + c) * cw, y: ntop + r * chh, w: cw, h: chh });
  });
  // Each cell takes the nearest free tile, nearest pairs first, so the moves are short.
  const pairs = [];
  cells.forEach((c, ci) => tiles.forEach((t, ti) => pairs.push({ d: Math.hypot(c.x - t.wall.x, (c.y - t.wall.y) * 1.3), ci, ti })));
  pairs.sort((a, b) => a.d - b.d);
  const taken = cells.map(() => false);
  for (const p of pairs) {
    if (taken[p.ci] || tiles[p.ti].target) continue;
    taken[p.ci] = true;
    tiles[p.ti].target = cells[p.ci];
  }
  // Fewer photos than cells: the rest of the number pops in with repeats.
  cells.forEach((c, ci) => {
    if (!taken[ci]) tiles.push({ pic: ci % n, wall: c, target: c, extra: true, start: 0 });
  });
  for (const t of tiles) {
    if (!t.target) continue;
    const along = (t.target.x - nleft) / Math.max(1, nw - cw);
    t.moveStart = s.revealAt + along * REVEAL + random(t.pic * 31 + 5) * 0.08;
  }
  return tiles;
}

const easeIn = (k) => k * k * k;
const clamp01 = (k) => Math.max(0, Math.min(1, k));

function draw(ctx, t, info) {
  const s = info.settings;
  const W = info.width, H = info.height, S = W / W0;
  const photos = info.photos || [];
  const tiles = plan(s, photos.length || 100);
  const brand = info.colours.brand.length ? info.colours.brand : ["#1b6b93", "#146c53", "#b97a1a"];

  // A slow push-in over the whole piece, about the centre.
  const cam = 1 + s.push * clamp01(t / info.duration);
  ctx.translate(W / 2, H / 2);
  ctx.scale(cam, cam);
  ctx.translate(-W / 2, -H / 2);

  // Tiles flying into the number go on top.
  const list = tiles.map((tile, i) => ({ tile, i, top: tile.target && t > tile.moveStart })).sort((a, b) => a.top - b.top);
  for (const { tile, i } of list) {
    let r = tile.wall, opacity = 1, scale = 1, dx = 0, dy = 0, rot = 0, gap = s.gap, glow = 0, edgeA = s.edgeBright;
    if (tile.extra) {
      const k = clamp01((t - (s.revealAt + REVEAL + MOVE * 0.5)) / TILE_IN);
      if (k <= 0) continue;
      scale = 0.4 + 0.6 * ease.out(k);
      opacity = clamp01(k * 3);
    } else {
      // Popping onto the wall.
      const k = clamp01((t - tile.start) / TILE_IN);
      if (k <= 0) continue;
      scale = 0.4 + 0.6 * ease.out(k);
      opacity = clamp01(k * 3);
      if (tile.target) {
        // Into the number, with a small lift on the way.
        const m = ease.inOut(clamp01((t - tile.moveStart) / MOVE));
        const a = tile.wall, b = tile.target;
        r = { x: lerp(a.x, b.x, m), y: lerp(a.y, b.y, m), w: lerp(a.w, b.w, m), h: lerp(a.h, b.h, m) };
        scale *= 1 + 0.12 * Math.sin(Math.PI * m);
      } else {
        // Falling away.
        const f = clamp01((t - s.revealAt - random(i * 17 + 3) * 0.5) / FALL);
        const e = easeIn(f);
        dy = e * 900;
        rot = e * (random(i * 23 + 9) - 0.5) * 0.7;
        opacity *= 1 - clamp01((f - 0.4) / 0.6);
        if (opacity <= 0.001) continue;
      }
    }
    if (tile.target) {
      // The edge flashes as it lands, and a shine crosses the number.
      const since = t - ((tile.moveStart || s.revealAt + REVEAL) + MOVE * 0.85);
      if (since > 0) edgeA = Math.max(edgeA, 0.95 * Math.exp(-since / 0.25));
      const d = ((t - s.shineAt) / 0.9) * 1.4 - 0.2 - (tile.target.x + tile.target.w / 2) / W0;
      glow = 0.4 * Math.exp(-(d * d) / 0.004);
    }

    const w = Math.max(0, r.w - gap) * S, h = Math.max(0, r.h - gap) * S;
    const cx = (r.x + r.w / 2 + dx) * S, cy = (r.y + r.h / 2 + dy) * S;
    const rad = Math.min(s.corner * S, w / 2, h / 2);
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    // A soft shadow as plain shapes (shadowBlur on this many tiles is too slow at 4K).
    for (let k = 1; k <= 3; k++) {
      ctx.fillStyle = "rgba(0,0,0," + 0.12 / k + ")";
      ctx.beginPath();
      ctx.roundRect(-w / 2 - k * 3 * S, -h / 2 - k * 2 * S + 6 * S, w + k * 6 * S, h + k * 6 * S, rad + k * 3 * S);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, rad);
    ctx.save();
    ctx.clip();
    const photo = photos.length ? photos[tile.pic % photos.length] : null;
    if (photo) {
      // Cropped to the tile's shape, never stretched.
      const want = w / Math.max(1, h), has = photo.width / photo.height;
      let sw = photo.width, sh = photo.height;
      if (has > want) sw = sh * want; else sh = sw / want;
      ctx.drawImage(photo.bitmap, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, -w / 2, -h / 2, w, h);
    } else {
      ctx.fillStyle = brand[tile.pic % brand.length];
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = "rgba(255,255,255," + (0.08 + 0.18 * random(tile.pic * 3 + 1)) + ")";
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
    if (glow > 0.01) {
      ctx.fillStyle = "rgba(255,255,255," + glow + ")";
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
    if (s.edge > 0 && edgeA > 0) {
      ctx.strokeStyle = "rgba(255,255,255," + edgeA + ")";
      ctx.lineWidth = s.edge * S;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + ctx.lineWidth / 2, -h / 2 + ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth, Math.max(0, rad - ctx.lineWidth / 2));
      ctx.stroke();
    }
    ctx.restore();
  }
}`;
