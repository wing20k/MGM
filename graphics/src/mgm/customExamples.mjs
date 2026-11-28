// Custom code for Show example (20 Nov 2026): one of each kind of job Custom does, written as a
// chatbot would answer the prompt, each with its settings. Plain JavaScript for the sandbox: no
// backticks or ${} in the code, as each is kept in a template string. The year wall is in
// yearWallCode.mjs. The photo-set ones draw stand-in pictures when there's no photo set.

/** A circle and arrow that draw themselves on, with words: straight over footage. */
export const DRAWN_ON_SHOT = String.raw`const settings = {
  label: { label: "Words", words: "The new lab" },
  circle: { label: "Circle", place: [0.64, 0.42] },
  labelPlace: { label: "Words place", place: [0.25, 0.75] },
  circleSize: { label: "Circle size", size: 170 },
  textSize: { label: "Text size", size: 60 },
  thickness: { label: "Line thickness", size: 9 },
  line: { label: "Line colour", colour: "#ffffff" },
  drawAt: { label: "Starts drawing", seconds: 0.4 },
  wobble: { label: "Wobble", number: 1, min: 0, max: 3 },
};

// The first k (0 to 1) of a line through pts; gives back where it got to.
function partOf(ctx, pts, k) {
  const n = pts.length - 1;
  const end = clamp(k) * n;
  const whole = Math.floor(end);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i <= whole; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (whole >= n) return pts[n];
  const a = pts[whole], b = pts[whole + 1], f = end - whole;
  const at = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  ctx.lineTo(at[0], at[1]);
  return at;
}

// A line with a faint dark edge, so it reads on a bright shot.
function inked(ctx, path, width, colour, u) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  path();
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = width + 6 * u;
  ctx.stroke();
  path();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

function draw(ctx, t, info) {
  const s = info.settings, u = info.u, W = info.width, H = info.height;
  const cx = W * s.circle[0], cy = H * s.circle[1], R = s.circleSize * u;
  const lw = s.thickness * u;

  // The circle: drawn by hand, a little more than once round, never quite closing.
  const ring = [];
  const a0 = -2.3, turn = Math.PI * 2 * 1.08;
  for (let i = 0; i <= 120; i++) {
    const a = a0 + (turn * i) / 120;
    const r = R * (1 + s.wobble * (0.012 * Math.sin(2 * a + 1) + 0.01 * Math.sin(3 * a + 2)) + 0.06 * (i / 120));
    const ox = Math.cos(a) * r * 1.15, oy = Math.sin(a) * r * 0.88, tilt = -0.12;
    ring.push([cx + ox * Math.cos(tilt) - oy * Math.sin(tilt), cy + ox * Math.sin(tilt) + oy * Math.cos(tilt)]);
  }
  const kRing = ease.inOut(clamp((t - s.drawAt) / 0.9));
  if (kRing > 0) inked(ctx, () => partOf(ctx, ring, kRing), lw, s.line, u);

  // The words, written in from the left.
  ctx.font = "600 " + s.textSize * u + "px " + info.font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lx = W * s.labelPlace[0], ly = H * s.labelPlace[1];
  const tw = ctx.measureText(s.label).width;
  const kText = ease.out(clamp((t - s.drawAt - 1.3) / 0.7));
  if (kText > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(lx - tw / 2 - 20 * u, ly - s.textSize * u, (tw + 40 * u) * kText, s.textSize * u * 2);
    ctx.clip();
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 7 * u;
    ctx.strokeText(s.label, lx, ly);
    ctx.fillStyle = s.line;
    ctx.fillText(s.label, lx, ly);
    ctx.restore();
  }

  // The arrow: from the words to the circle's edge, curving a little.
  const dx = cx - lx, dy = cy - ly, len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const out = Math.min((tw / 2 + 18 * u) / Math.max(0.01, Math.abs(ux)), (s.textSize * u * 0.6 + 18 * u) / Math.max(0.01, Math.abs(uy)));
  const sx = lx + ux * out, sy = ly + uy * out;
  const edge = R * 1.05 + 22 * u;
  const ex = cx - ux * edge * 1.06, ey = cy - uy * edge * 0.9;
  const mx = (sx + ex) / 2 - uy * len * 0.18, my = (sy + ey) / 2 + ux * len * 0.18;
  const curve = [];
  for (let i = 0; i <= 40; i++) {
    const k = i / 40;
    curve.push([(1 - k) * (1 - k) * sx + 2 * (1 - k) * k * mx + k * k * ex, (1 - k) * (1 - k) * sy + 2 * (1 - k) * k * my + k * k * ey]);
  }
  const kArrow = ease.inOut(clamp((t - s.drawAt - 0.9) / 0.6));
  if (kArrow > 0) inked(ctx, () => partOf(ctx, curve, kArrow), lw, s.line, u);
  // Its head, once the line is there.
  const kHead = ease.out(clamp((t - s.drawAt - 1.45) / 0.2));
  if (kHead > 0) {
    const a = Math.atan2(ey - curve[37][1], ex - curve[37][0]);
    const hl = 34 * u * kHead;
    inked(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(ex - Math.cos(a - 0.5) * hl, ey - Math.sin(a - 0.5) * hl);
      ctx.lineTo(ex, ey);
      ctx.lineTo(ex - Math.cos(a + 0.5) * hl, ey - Math.sin(a + 0.5) * hl);
    }, lw, s.line, u);
  }
}`;

// Shared by the Brand ones: a highlight that stands out on the background chosen.
const ACCENT = String.raw`
function rgbOf(h) {
  h = String(h).replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function apart(a, b) {
  const p = rgbOf(a), q = rgbOf(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
// The colour asked for, or the brand colour furthest from the background if it's too close.
function accentOn(want, info) {
  const bg = info.colours.background;
  if (!bg || apart(want, bg) > 140) return want;
  let best = want, far = -1;
  for (const c of info.colours.brand) if (apart(c, bg) > far) { far = apart(c, bg); best = c; }
  return best;
}
`;

/** Four steps round a circle, lit in turn by a travelling dot: Brand, on the background. */
export const CYCLE = String.raw`const settings = {
  step1: { label: "Step 1", words: "Plan" },
  step2: { label: "Step 2", words: "Make" },
  step3: { label: "Step 3", words: "Test" },
  step4: { label: "Step 4", words: "Learn" },
  middle: { label: "In the middle", words: "Each term" },
  centre: { label: "Cycle", place: [0.5, 0.5] },
  radius: { label: "Size", size: 260 },
  textSize: { label: "Text size", size: 46 },
  accent: { label: "Highlight", colour: "#f5842b" },
  startAt: { label: "Dot starts", seconds: 1.4 },
  lap: { label: "Seconds per lap", number: 3.5, min: 1.5, max: 10 },
};
` + ACCENT + String.raw`
function draw(ctx, t, info) {
  const s = info.settings, u = info.u, W = info.width, H = info.height;
  const ink = info.colours.ink, accent = accentOn(s.accent, info);
  const cx = W * s.centre[0], cy = H * s.centre[1], R = s.radius * u;
  const words = [s.step1, s.step2, s.step3, s.step4];
  const top = -Math.PI / 2;

  // The track, drawn round from the top.
  const kRing = ease.inOut(clamp((t - 0.2) / 0.9));
  ctx.lineCap = "round";
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 6 * u;
  ctx.beginPath();
  ctx.arc(cx, cy, R, top, top + Math.PI * 2 * kRing);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // The dot goes round a whole number of laps, easing to a stop at the top a second before the end.
  const stopAt = Math.max(s.startAt + 0.5, info.duration - 1.2);
  const laps = Math.max(1, Math.round((stopAt - s.startAt) / s.lap));
  const moving = t >= s.startAt;
  const travel = Math.PI * 2 * laps * ease.inOut(clamp((t - s.startAt) / (stopAt - s.startAt)));

  // The middle words.
  const kMid = ease.out(clamp((t - 0.7) / 0.6));
  if (kMid > 0 && s.middle) {
    ctx.globalAlpha = kMid * 0.85;
    ctx.fillStyle = ink;
    ctx.font = s.textSize * 0.85 * u + "px " + info.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.middle, cx, cy + (1 - kMid) * 12 * u);
    ctx.globalAlpha = 1;
  }

  // Its trail: a fading arc behind it.
  if (moving) {
    for (let k = 0; k < 10; k++) {
      ctx.strokeStyle = accent;
      ctx.globalAlpha = (1 - k / 10) * 0.7;
      ctx.lineWidth = (10 - k * 0.6) * u;
      ctx.beginPath();
      ctx.arc(cx, cy, R, top + travel - (k + 1) * 0.06, top + travel - k * 0.06);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // The steps: a node each, lit when the dot first reaches it.
  for (let i = 0; i < 4; i++) {
    const a = top + (i * Math.PI) / 2;
    const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    const pop = ease.out(clamp((t - 0.5 - i * 0.15) / 0.4));
    if (pop <= 0) continue;
    // Each time the dot reaches it: where the eased run reaches the node's share of each lap.
    let lastPass = -1;
    for (let lap = 0; lap <= laps; lap++) {
      const share = (i / 4 + lap) / laps;
      if (share > 1) break;
      let lo = 0, hi = 1;
      for (let j = 0; j < 24; j++) { const mid = (lo + hi) / 2; if (ease.inOut(mid) < share) lo = mid; else hi = mid; }
      const at = s.startAt + hi * (stopAt - s.startAt);
      if (t >= at) lastPass = at;
    }
    const lit = moving && lastPass >= 0;
    const since = t - lastPass;
    const bump = lit ? 1 + 0.35 * Math.exp(-Math.max(0, since) / 0.18) * clamp(since / 0.05) : 1;
    const r = 20 * u * pop * bump;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = lit ? accent : info.colours.background || "rgba(0,0,0,0.6)";
    ctx.fill();
    ctx.lineWidth = 5 * u;
    ctx.strokeStyle = lit ? accent : ink;
    ctx.stroke();

    // The step's words, outside its node.
    const kw = ease.out(clamp((t - 0.7 - i * 0.15) / 0.5));
    if (kw <= 0) continue;
    // The step the dot last passed is the current one: bold and bright.
    const current = lit && moving && Math.floor((((travel + 0.001) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 2)) === i;
    ctx.globalAlpha = kw * (current ? 1 : lit ? 0.85 : 0.6);
    ctx.fillStyle = ink;
    ctx.font = (current ? "700 " : "") + s.textSize * u + "px " + info.font;
    const gap = 40 * u + (1 - kw) * 14 * u;
    ctx.textAlign = i === 1 ? "left" : i === 3 ? "right" : "center";
    ctx.textBaseline = i === 0 ? "bottom" : i === 2 ? "top" : "middle";
    ctx.fillText(words[i], x + (i === 1 ? gap : i === 3 ? -gap : 0), y + (i === 0 ? -gap : i === 2 ? gap : 0));
    ctx.globalAlpha = 1;
  }

  // The dot itself.
  if (moving) {
    const x = cx + Math.cos(top + travel) * R, y = cy + Math.sin(top + travel) * R;
    const k = ease.out(clamp((t - s.startAt) / 0.3));
    ctx.beginPath();
    ctx.arc(x, y, 13 * u * k, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
  }
}`;

/** A grid of figures, some filling in to show a share: Brand, on the background. */
export const FILLING = String.raw`const settings = {
  big: { label: "Big words", words: "1 in 4" },
  caption: { label: "Words under it", words: "of us cycle to work" },
  total: { label: "Figures", number: 40, min: 4, max: 100 },
  filled: { label: "Filled in", number: 10, min: 0, max: 100 },
  accent: { label: "Filled colour", colour: "#f5842b" },
  bigSize: { label: "Big words size", size: 150 },
  textSize: { label: "Text size", size: 46 },
  fillAt: { label: "Filling starts", seconds: 1.6 },
  fillFor: { label: "Filling takes (seconds)", number: 1.8, min: 0.3, max: 6 },
};
` + ACCENT + String.raw`
// One figure: a head and shoulders, standing in a box w wide and h high, bottom centre at (x, y).
function figure(ctx, x, y, w, h) {
  const head = h * 0.2;
  ctx.beginPath();
  ctx.arc(x, y - h + head, head, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x - w * 0.42, y - h + head * 2.3, w * 0.84, h - head * 2.3, [w * 0.4, w * 0.4, w * 0.08, w * 0.08]);
  ctx.fill();
}

function draw(ctx, t, info) {
  const s = info.settings, u = info.u, W = info.width, H = info.height;
  const ink = info.colours.ink, accent = accentOn(s.accent, info);
  const total = Math.max(1, Math.round(s.total)), filled = Math.max(0, Math.min(total, Math.round(s.filled)));

  // The figures fill the left of the area, as big as they fit.
  const aw = W * 0.56, ah = H * 0.86, ax = W * 0.03, ay = H * 0.07;
  let best = { cols: 1, cell: 0 };
  for (let cols = 1; cols <= total; cols++) {
    const rows = Math.ceil(total / cols);
    const cell = Math.min(aw / cols / 0.62, ah / rows);
    if (cell > best.cell) best = { cols, cell };
  }
  const cols = best.cols, rows = Math.ceil(total / cols);
  const ch = best.cell, cw = ch * 0.62;
  const ox = ax + (aw - cols * cw) / 2, oy = ay + (ah - rows * ch) / 2;
  for (let i = 0; i < total; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    const k = ease.out(clamp((t - 0.2 - (c + r) * 0.035) / 0.45));
    if (k <= 0) continue;
    const at = s.fillAt + (filled > 1 ? (i / (filled - 1)) * s.fillFor : 0);
    const on = i < filled && t >= at;
    const bump = on ? 1 + 0.25 * Math.exp(-(t - at) / 0.15) : 1;
    ctx.save();
    ctx.translate(ox + c * cw + cw / 2, oy + (r + 1) * ch - ch * 0.08);
    ctx.scale(k * bump, k * bump);
    ctx.fillStyle = on ? accent : ink;
    ctx.globalAlpha = on ? 1 : 0.3;
    figure(ctx, 0, 0, cw * 0.78, ch * 0.84);
    ctx.restore();
  }

  // The big words and the line under them, on the right.
  const tx = W * 0.79, ty = H * 0.47;
  const kb = ease.out(clamp((t - s.fillAt + 0.2) / 0.6));
  if (kb > 0) {
    ctx.globalAlpha = kb;
    ctx.fillStyle = accent;
    ctx.font = "700 " + s.bigSize * u + "px " + info.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.save();
    ctx.translate(tx, ty);
    const g = 0.85 + 0.15 * kb;
    ctx.scale(g, g);
    ctx.fillText(s.big, 0, 0);
    ctx.restore();
  }
  const kc = ease.out(clamp((t - s.fillAt - 0.3) / 0.6));
  if (kc > 0) {
    ctx.globalAlpha = kc;
    ctx.fillStyle = ink;
    ctx.font = s.textSize * u + "px " + info.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    // Wrapped to the right-hand side.
    const maxW = W * 0.36, lines = [];
    let line = "";
    for (const word of String(s.caption).split(/\s+/)) {
      const next = line ? line + " " + word : word;
      if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = word; } else line = next;
    }
    if (line) lines.push(line);
    lines.forEach((l, i) => ctx.fillText(l, tx, ty + 30 * u + i * s.textSize * 1.2 * u + (1 - kc) * 12 * u));
  }
  ctx.globalAlpha = 1;
}`;

/** The sea at dawn: Free rein, a whole painted scene on a card. */
export const DAWN = String.raw`const settings = {
  caption: { label: "Caption", words: "A new day" },
  captionPlace: { label: "Caption place", place: [0.5, 0.84] },
  sun: { label: "Sun", place: [0.63, 0.4] },
  sunUp: { label: "Sun up by", seconds: 6 },
  captionAt: { label: "Caption comes in", seconds: 5 },
  skyTop: { label: "Sky colour", colour: "#2c4a7a" },
  glow: { label: "Dawn colour", colour: "#f7a25a" },
  sea: { label: "Sea colour", colour: "#163a5c" },
  birds: { label: "Birds", number: 5, min: 0, max: 14 },
  stars: { label: "Stars", number: 90, min: 0, max: 300 },
  push: { label: "Slow push-in", number: 0.06, min: 0, max: 0.2 },
};

function rgbOf(h) {
  const n = parseInt(String(h).replace("#", ""), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
// Between two colours, as a hex colour (so it can be mixed again).
function mix(a, b, k) {
  const p = rgbOf(a), q = rgbOf(b);
  const h = (v) => ("0" + Math.round(clamp(v, 0, 255)).toString(16)).slice(-2);
  return "#" + h(lerp(p[0], q[0], k)) + h(lerp(p[1], q[1], k)) + h(lerp(p[2], q[2], k));
}
function hills(ctx, W, base, height, seed, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(-W * 0.1, base + 10);
  for (let x = -W * 0.1; x <= W * 1.1; x += W / 60) {
    const k = x / W;
    const y = base - height * (0.5 + 0.3 * Math.sin(k * 5 + seed) + 0.2 * Math.sin(k * 13 + seed * 2)) * clamp(1.4 - Math.abs(k - 0.25 - seed * 0.1) * 1.6, 0, 1);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W * 1.1, base + 10);
  ctx.closePath();
  ctx.fill();
}

function draw(ctx, t, info) {
  const s = info.settings, u = info.u, W = info.width, H = info.height;
  const k = ease.inOut(clamp(t / s.sunUp));
  const horizon = H * 0.62;

  // A slow push-in, about the middle.
  const cam = 1 + s.push * clamp(t / info.duration);
  ctx.translate(W / 2, H * 0.55);
  ctx.scale(cam, cam);
  ctx.translate(-W / 2, -H * 0.55);

  // The sky, night to dawn.
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, mix("#05081a", s.skyTop, k));
  sky.addColorStop(0.6, mix("#121a3a", mix(s.skyTop, s.glow, 0.45), k));
  sky.addColorStop(1, mix("#1d2446", s.glow, k));
  ctx.fillStyle = sky;
  ctx.fillRect(-W * 0.2, -H * 0.2, W * 1.4, horizon + H * 0.2);

  // Stars, fading as it gets light.
  const starA = clamp(1 - k * 1.4);
  for (let i = 0; i < Math.round(s.stars) && starA > 0; i++) {
    const x = random(i * 3 + 1) * W, y = random(i * 3 + 2) * horizon * 0.85;
    ctx.globalAlpha = starA * (0.5 + 0.5 * Math.sin(t * 2 + i)) * (1 - y / horizon);
    ctx.fillStyle = "#ffffff";
    const r = (0.8 + random(i * 3 + 3) * 1.6) * u;
    ctx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1;

  // The sun, rising to its place, with its glow.
  const sx = W * s.sun[0], sy = lerp(horizon + 90 * u, H * s.sun[1], k), sr = 70 * u;
  const glow = ctx.createRadialGradient(sx, sy, sr * 0.5, sx, sy, sr * 7);
  glow.addColorStop(0, mix(s.glow, "#ffffff", 0.3));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.55 * k;
  ctx.fillStyle = glow;
  ctx.fillRect(-W * 0.2, -H * 0.2, W * 1.4, horizon + H * 0.2);
  ctx.globalAlpha = 1;
  const disc = ctx.createRadialGradient(sx, sy - sr * 0.3, sr * 0.1, sx, sy, sr);
  disc.addColorStop(0, "#fffbe8");
  disc.addColorStop(1, mix(s.glow, "#ffe9a8", 0.6));
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();

  // Far headlands, hazy, then nearer ones, darker.
  hills(ctx, W, horizon, H * 0.07, 0.4, mix("#0b1026", mix(s.skyTop, "#1b1830", 0.5), k * 0.8));
  hills(ctx, W, horizon, H * 0.04, 2.1, mix("#070a1c", mix(s.sea, "#0d0f20", 0.5), k * 0.7));

  // The sea, catching the sky.
  const sea = ctx.createLinearGradient(0, horizon, 0, H * 1.2);
  sea.addColorStop(0, mix("#10183a", mix(s.sea, s.glow, 0.18), k));
  sea.addColorStop(1, mix("#03050f", mix(s.sea, "#000000", 0.35), k));
  ctx.fillStyle = sea;
  ctx.fillRect(-W * 0.2, horizon, W * 1.4, H * 0.8);

  // The sun's path on the water, shimmering.
  for (let j = 0; j < 46; j++) {
    const f = j / 46;
    const y = horizon + 4 * u + f * f * (H - horizon) * 1.05;
    const w = (40 + 260 * f) * u * (0.6 + 0.4 * Math.sin(t * 2.3 + j * 1.7));
    ctx.globalAlpha = k * (1 - f) * 0.6;
    ctx.fillStyle = mix(s.glow, "#fff4d6", 0.5);
    ctx.fillRect(sx - w / 2 + Math.sin(t * 1.3 + j) * 18 * u, y, w, (1.5 + 4 * f) * u);
  }
  ctx.globalAlpha = 1;

  // Waves: lines further apart as they come nearer.
  for (let row = 0; row < 16; row++) {
    const f = (row + 1) / 16;
    const y = horizon + f * f * (H - horizon) * 1.1;
    ctx.strokeStyle = "rgba(255,255,255," + (0.03 + 0.09 * f) * (0.4 + 0.6 * k) + ")";
    ctx.lineWidth = (1 + 2 * f) * u;
    ctx.beginPath();
    for (let x = -W * 0.1; x <= W * 1.1; x += 24 * u) {
      const yy = y + Math.sin(x / (90 * u * (0.5 + f)) + t * (0.8 + f) + row) * 5 * u * f;
      if (x <= -W * 0.1) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  // Birds crossing, wings beating.
  for (let i = 0; i < Math.round(s.birds); i++) {
    const speed = 0.07 + random(i * 7 + 1) * 0.05;
    const x = (-0.15 + ((t * speed + random(i * 7 + 2) * 1.3) % 1.4)) * W;
    const y = H * (0.18 + random(i * 7 + 3) * 0.25) + Math.sin(t * 0.8 + i) * 8 * u;
    const size = (18 + random(i * 7 + 4) * 14) * u;
    const flap = Math.sin(t * (7 + i % 3) + i * 2) * 0.6;
    ctx.strokeStyle = mix("#0a0d1c", "#2a2235", k);
    ctx.lineWidth = 2.6 * u;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - size, y - size * flap);
    ctx.quadraticCurveTo(x - size * 0.4, y - size * 0.5 * flap - size * 0.2, x, y);
    ctx.quadraticCurveTo(x + size * 0.4, y - size * 0.5 * flap - size * 0.2, x + size, y - size * flap);
    ctx.stroke();
  }

  // A soft darkening at the edges.
  const vig = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.4, W / 2, H * 0.55, W * 0.75);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = vig;
  ctx.fillRect(-W * 0.2, -H * 0.2, W * 1.4, H * 1.4);

  // The caption.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const kc = ease.out(clamp((t - s.captionAt) / 1));
  if (kc > 0 && s.caption) {
    ctx.globalAlpha = kc;
    ctx.font = "600 " + 64 * u + "px " + info.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 18 * u;
    ctx.fillStyle = "#fff8ec";
    ctx.fillText(s.caption, W * s.captionPlace[0], H * s.captionPlace[1] + (1 - kc) * 16 * u);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }
}`;

// Shared by the photo-set ones: a photo cropped to a shape, or a stand-in when there are none.
const PHOTO = String.raw`
function photoIn(ctx, photo, x, y, w, h, n) {
  if (photo) {
    const want = w / Math.max(1, h), has = photo.width / photo.height;
    let sw = photo.width, sh = photo.height;
    if (has > want) sw = sh * want; else sh = sw / want;
    ctx.drawImage(photo.bitmap, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, x, y, w, h);
    return;
  }
  // A stand-in: a sky, a hill and a sun, in one of a few colourings.
  const tints = [["#7fb6e0", "#3f8a5a"], ["#f2b880", "#8a5a3f"], ["#9fd3c7", "#2f6f73"], ["#c7b3e6", "#5a4a8a"]];
  const c = tints[n % tints.length];
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, c[0]);
  g.addColorStop(1, "#ffffff");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.arc(x + w * 0.72, y + h * 0.32, h * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c[1];
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + h * 0.75);
  ctx.quadraticCurveTo(x + w * 0.35, y + h * 0.4, x + w * 0.6, y + h * 0.7);
  ctx.quadraticCurveTo(x + w * 0.8, y + h * 0.6, x + w, y + h * 0.72);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
}
`;

/** Polaroids dropping onto a corkboard, one after another, and pinned: Free rein, photo set. */
export const CORKBOARD = String.raw`const settings = {
  firstDrop: { label: "First photo lands", seconds: 0.5 },
  lastDrop: { label: "Last photo lands", seconds: 4.5 },
  size: { label: "Photo size", number: 1, min: 0.5, max: 1.6 },
  tilt: { label: "Tilt (degrees)", number: 7, min: 0, max: 20 },
  board: { label: "Board colour", colour: "#b98a5e" },
  frame: { label: "Frame colour", colour: "#6b4423" },
  pin: { label: "Pin colour", colour: "#d63a3a" },
  seed: { label: "Shuffle", number: 3, min: 1, max: 999 },
};
` + PHOTO + String.raw`
function draw(ctx, t, info) {
  const s = info.settings, u = info.u, W = info.width, H = info.height;
  const photos = info.photos || [];
  const n = photos.length || 6;

  // A gentle push-in over the whole thing.
  const cam = 1 + 0.03 * clamp(t / info.duration);
  ctx.translate(W / 2, H / 2);
  ctx.scale(cam, cam);
  ctx.translate(-W / 2, -H / 2);

  // The board: cork, speckled, in a wooden frame.
  ctx.fillStyle = s.board;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 1600; i++) {
    const v = random(i * 5 + 1);
    ctx.fillStyle = v > 0.5 ? "rgba(255,240,210,0.16)" : "rgba(60,30,10,0.18)";
    const r = (1.5 + random(i * 5 + 2) * 3) * u;
    ctx.fillRect(random(i * 5 + 3) * W, random(i * 5 + 4) * H, r, r * 0.8);
  }
  const fw = 30 * u;
  ctx.lineWidth = fw;
  ctx.strokeStyle = s.frame;
  ctx.strokeRect(fw / 2, fw / 2, W - fw, H - fw);
  ctx.lineWidth = 6 * u;
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.strokeRect(fw + 3 * u, fw + 3 * u, W - 2 * fw - 6 * u, H - 2 * fw - 6 * u);

  // A loose grid, as big as fits: each polaroid's photo is 4:3, with a deeper border below.
  const m = fw + 40 * u, aw = W - 2 * m, ah = H - 2 * m;
  const ratio = 0.06 + 0.88 * 0.75 + 0.2; // height over width
  let best = { cols: 1, w: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const w = Math.min(aw / cols, ah / rows / ratio);
    if (w > best.w) best = { cols, w };
  }
  const cols = best.cols, rows = Math.ceil(n / cols);
  const cw = aw / cols, chh = ah / rows;
  const pw = best.w * 0.8 * s.size, ph = pw * ratio;

  // Which lands when: in a shuffled order, spread from the first landing to the last.
  const order = [];
  for (let i = 0; i < n; i++) order.push({ i, k: random(s.seed * 100 + i) });
  order.sort((a, b) => a.k - b.k);
  order.forEach((o, rank) => {
    const i = o.i;
    const land = s.firstDrop + (n > 1 ? (rank / (n - 1)) * (s.lastDrop - s.firstDrop) : 0);
    const k = clamp((t - (land - 0.55)) / 0.55);
    if (k <= 0) return;
    const r = Math.floor(i / cols), c = i % cols;
    const inRow = r === rows - 1 ? n - r * cols : cols;
    const x = m + (cols - inRow) * cw / 2 + (c + 0.5) * cw + (random(i * 11 + s.seed) - 0.5) * cw * 0.26;
    const y = m + (r + 0.5) * chh + (random(i * 13 + s.seed) - 0.5) * chh * 0.2;
    const rot = ((random(i * 17 + s.seed) - 0.5) * 2 * s.tilt * Math.PI) / 180;
    // Dropping in: bigger and higher, settling with a small bounce.
    const e = 1 - Math.pow(1 - k, 3) + Math.sin(k * Math.PI) * 0.06;
    const lift = 1 - e;
    ctx.save();
    ctx.translate(x, y - lift * 60 * u);
    ctx.rotate(rot * (0.6 + 0.4 * e));
    const sc = 1 + lift * 0.35;
    ctx.scale(sc, sc);
    ctx.globalAlpha = clamp(k * 3);
    // Its shadow, further off while it's in the air.
    ctx.fillStyle = "rgba(0,0,0," + (0.28 - lift * 0.12) + ")";
    ctx.fillRect(-pw / 2 + (6 + lift * 30) * u, -ph / 2 + (10 + lift * 40) * u, pw, ph);
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.fillRect(-pw / 2 + (3 + lift * 20) * u, -ph / 2 + (5 + lift * 25) * u, pw + 4 * u, ph + 4 * u);
    // The polaroid and its photo.
    ctx.fillStyle = "#fbfaf4";
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    const inset = pw * 0.06;
    photoIn(ctx, photos.length ? photos[i % photos.length] : null, -pw / 2 + inset, -ph / 2 + inset, pw - inset * 2, (pw - inset * 2) * 0.75, i);
    ctx.strokeStyle = "rgba(0,0,0,0.08)";
    ctx.lineWidth = 1.5 * u;
    ctx.strokeRect(-pw / 2 + inset, -ph / 2 + inset, pw - inset * 2, (pw - inset * 2) * 0.75);
    // The pin, pushed in as it lands.
    const kp = ease.out(clamp((t - land) / 0.2));
    if (kp > 0) {
      const pr = Math.max(10 * u, pw * 0.06) * (1 + (1 - kp) * 0.8);
      ctx.globalAlpha = kp;
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.arc(4 * u, -ph / 2 + inset * 0.5 + 5 * u, pr, 0, Math.PI * 2);
      ctx.fill();
      const g = ctx.createRadialGradient(-pr * 0.3, -ph / 2 + inset * 0.5 - pr * 0.3, pr * 0.1, 0, -ph / 2 + inset * 0.5, pr);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.35, s.pin);
      g.addColorStop(1, "rgba(0,0,0,0.6)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -ph / 2 + inset * 0.5, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });
}`;

/** Strips of film running across, the photos as frames: Free rein, straight over footage, photo set. */
export const FILM_STRIP = String.raw`const settings = {
  strip: { label: "Strips", place: [0.5, 0.5] },
  rows: { label: "Strips (1 to 3)", number: 2, min: 1, max: 3 },
  frameHeight: { label: "Frame height", size: 250 },
  tilt: { label: "Tilt (degrees)", number: -6, min: -25, max: 25 },
  speed: { label: "Photos per second", number: 1.1, min: 0.2, max: 4 },
  restAt: { label: "Comes to rest", seconds: 8.5 },
  film: { label: "Film colour", colour: "#161616" },
  seed: { label: "Shuffle", number: 5, min: 1, max: 999 },
};
` + PHOTO + String.raw`
function draw(ctx, t, info) {
  const s = info.settings, u = info.u, W = info.width, H = info.height;
  const photos = info.photos || [];
  const n = photos.length || 8;
  const rows = Math.max(1, Math.min(3, Math.round(s.rows)));
  const fh = s.frameHeight * u, fw = fh * 16 / 9;
  const band = fh * 0.22, sh = fh + band * 2, cell = fw + fh * 0.12;
  const reach = Math.hypot(W, H);

  // A shuffled order of the photos, the same every frame.
  const order = [];
  for (let i = 0; i < n; i++) order.push({ i, k: random(s.seed * 100 + i) });
  order.sort((a, b) => a.k - b.k);

  // How far it's run: steady, then slowing to a stop at restAt.
  const v = s.speed * cell, slow = 1.5;
  const steady = Math.max(0, s.restAt - slow);
  const tau = clamp(t - steady, 0, slow);
  const run = v * Math.min(t, steady) + (t > steady ? v * tau - (v * tau * tau) / (2 * slow) : 0);

  ctx.translate(W * s.strip[0], H * s.strip[1]);
  ctx.rotate((s.tilt * Math.PI) / 180);
  for (let r = 0; r < rows; r++) {
    const y = (r - (rows - 1) / 2) * sh * 1.18;
    const dir = r % 2 ? -1 : 1;
    const shift = run * dir + r * cell * 0.37;
    // The film, then its frames.
    ctx.fillStyle = s.film;
    ctx.fillRect(-reach, y - sh / 2, reach * 2, sh);
    const first = Math.floor((-reach - shift) / cell) - 1;
    const last = Math.ceil((reach - shift) / cell) + 1;
    for (let c = first; c <= last; c++) {
      const x = c * cell + shift;
      const idx = order[(((c + r * Math.floor(n / 2)) % n) + n) % n].i;
      photoIn(ctx, photos.length ? photos[idx] : null, x - fw / 2, y - fh / 2, fw, fh, idx);
    }
    // The sprocket holes, cut right through, so the footage shows.
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    const hw = band * 0.62, hh = band * 0.46, step = hw * 2.1;
    const off = ((shift % step) + step) % step;
    for (let x = -reach + off - step; x < reach; x += step) {
      ctx.beginPath();
      ctx.roundRect(x, y - sh / 2 + (band - hh) / 2, hw, hh, hh * 0.25);
      ctx.roundRect(x, y + sh / 2 - band + (band - hh) / 2, hw, hh, hh * 0.25);
      ctx.fill();
    }
    ctx.restore();
  }
}`;
