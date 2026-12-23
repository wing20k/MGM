// Colours in a .pptx: a shape's fill, outline and words, as hex. PowerPoint keeps many as
// the theme's names (accent2, lt1, tx1…) with adjustments (lighter, darker, see-through),
// so the theme and the master's colour map are read once per slide and every colour is
// worked out to what PowerPoint shows. Colours stay the deck's own; nothing is moved to
// the brand.

const NAMES = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
const PRESET = { black: "000000", white: "FFFFFF", red: "FF0000", green: "008000", blue: "0000FF", yellow: "FFFF00", gray: "808080", grey: "808080", orange: "FFA500" };

const kid = (el, name) => (el?.children ?? []).find((c) => c.name === name);

/** The theme's colours (by name) and the master's map (bg1 → lt1, tx1 → dk1…). */
export const readTheme = (theme, master) => {
  const scheme = {};
  const cs = theme && findDeep(theme, "a:clrScheme");
  for (const name of NAMES) {
    const c = kid(cs, `a:${name}`);
    const srgb = kid(c, "a:srgbClr")?.attrs.val;
    const sys = kid(c, "a:sysClr")?.attrs.lastClr;
    if (srgb || sys) scheme[name] = (srgb || sys).toUpperCase();
  }
  const map = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2", ...(findDeep(master, "p:clrMap")?.attrs ?? {}) };
  return { scheme, map };
};

const findDeep = (el, name) => {
  for (const c of el?.children ?? []) {
    if (c.name === name) return c;
    const f = findDeep(c, name);
    if (f) return f;
  }
  return undefined;
};

const toRgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
const toHex = (rgb) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

// Tint and shade work in linear light, so a 40% tint of a dark green is the pale grey-green
// PowerPoint shows, not a mid green.
const toLinear = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (l) => 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);

const toHsl = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
};
const fromHsl = ([h, s, l]) => {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    t = (t + 1) % 1;
    return 255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p);
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
};

/**
 * A colour element (a:srgbClr, a:schemeClr, a:sysClr, a:prstClr, or one holding them)
 * → "#RRGGBB" (or rgba() if it's see-through), or null. `fallback` stands in for phClr.
 */
export const colourOf = (el, theme, fallback = null) => {
  if (!el) return null;
  const c = ["a:srgbClr", "a:schemeClr", "a:sysClr", "a:prstClr", "a:scrgbClr"].includes(el.name) ? el : (el.children ?? []).find((x) => /^a:(srgb|scheme|sys|prst|scrgb)Clr$/.test(x.name));
  if (!c) return null;
  let hex;
  if (c.name === "a:srgbClr") hex = c.attrs.val;
  else if (c.name === "a:sysClr") hex = c.attrs.lastClr ?? (c.attrs.val === "window" ? "FFFFFF" : "000000");
  else if (c.name === "a:prstClr") hex = PRESET[c.attrs.val] ?? "000000";
  else if (c.name === "a:scrgbClr") hex = toHex(["r", "g", "b"].map((k) => (Number(c.attrs[k]) || 0) / 100000 * 255)).slice(1);
  else {
    const v = c.attrs.val;
    if (v === "phClr") {
      if (!fallback) return null;
      hex = fallback.replace("#", "");
    } else hex = theme.scheme[theme.map[v] ?? v] ?? theme.scheme[v];
  }
  if (!hex) return null;
  let rgb = toRgb(hex.toUpperCase());
  let alpha = 1;
  // Adjustments, in order (values are thousandths of a percent).
  for (const t of c.children ?? []) {
    const val = (Number(t.attrs.val) || 0) / 100000;
    const name = t.name.replace(/^a:/, "");
    if (name === "lumMod" || name === "lumOff") {
      const hsl = toHsl(rgb);
      hsl[2] = Math.min(1, Math.max(0, name === "lumMod" ? hsl[2] * val : hsl[2] + val));
      rgb = fromHsl(hsl);
    } else if (name === "tint") rgb = rgb.map((x) => fromLinear(toLinear(x) * val + (1 - val)));
    else if (name === "shade") rgb = rgb.map((x) => fromLinear(toLinear(x) * val));
    else if (name === "alpha") alpha = val;
    else if (name === "alphaOff") alpha = Math.min(1, Math.max(0, alpha + val));
  }
  const out = toHex(rgb);
  if (alpha >= 0.995) return out;
  const [r, g, b] = toRgb(out.slice(1));
  return `rgba(${r},${g},${b},${Math.round(alpha * 100) / 100})`;
};

/**
 * A shape's fill from its shape properties: solid, the first stop of a gradient, or none;
 * with nothing set, its style's fill (fillRef), if it has one.
 */
export const fillOf = (spPr, style, theme) => {
  if (kid(spPr, "a:noFill")) return null;
  const solid = kid(spPr, "a:solidFill");
  if (solid) return colourOf(solid, theme);
  const grad = kid(spPr, "a:gradFill");
  if (grad) return colourOf(kid(kid(grad, "a:gsLst"), "a:gs"), theme);
  const ref = kid(style, "a:fillRef");
  if (ref && Number(ref.attrs.idx) > 0) return colourOf(ref, theme);
  return null;
};

/** A shape's outline: { colour, width (EMU) }, or null for none. */
export const lineOf = (spPr, style, theme) => {
  const ln = kid(spPr, "a:ln");
  if (kid(ln, "a:noFill")) return null;
  const solid = kid(ln, "a:solidFill");
  const width = Number(ln?.attrs.w) || 12700;
  if (solid) return { colour: colourOf(solid, theme), width };
  const ref = kid(style, "a:lnRef");
  if (ref && Number(ref.attrs.idx) > 0) return { colour: colourOf(ref, theme), width: Number(ln?.attrs.w) || 12700 * Number(ref.attrs.idx) };
  return null;
};

/** The colour of a shape's words: the first run that sets one, else its style's font colour. */
export const wordsColourOf = (txBody, style, theme) => {
  for (const r of findAllDeep(txBody, "a:rPr")) {
    const c = colourOf(kid(r, "a:solidFill"), theme);
    if (c) return c;
  }
  const fontRef = kid(style, "a:fontRef");
  return fontRef ? colourOf(fontRef, theme) : null;
};

// "#RRGGBB" or "rgba(…)" → { rgb, alpha }, or null.
const readColour = (c) => {
  if (/^#[0-9a-f]{6}$/i.test(c ?? "")) return { rgb: toRgb(c.slice(1)), alpha: 1 };
  const m = /^rgba\(([\d.]+),([\d.]+),([\d.]+),([\d.]+)\)$/.exec(c ?? "");
  return m ? { rgb: [+m[1], +m[2], +m[3]], alpha: +m[4] } : null;
};
const lum = (rgb) => rgb.map(toLinear).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
/** How far apart two colours are to read, from 1 (the same) to 21 (black on white). */
export const contrast = (a, b) => {
  const [x, y] = [a, b].map((c) => lum(readColour(c)?.rgb ?? [0, 0, 0]));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const solid = (fill) => (readColour(fill)?.alpha ?? 0) >= 0.5;

/**
 * Words' colours, from what's behind them. A deck often puts a card's words in a text box over the card, not in it.
 * Those on a filled shape take the deck's colour (`said`), or black or white if it didn't say or can't be read there.
 * With no filled shape behind them they're on the graphic's own background, so they're left to its colour: the deck's
 * was for the deck's. `pieces` are back to front; each one's `said` is taken off.
 */
export const wordsOverShapes = (pieces) =>
  pieces.map(({ said, ...p }, i) => {
    if (!p.text || (p.kind === "shape" && solid(p.fill))) return p;
    const under = pieces.slice(0, i).findLast((s) => {
      if (s.kind !== "shape" || !solid(s.fill)) return false;
      const w = Math.min(p.x + p.w, s.x + s.w) - Math.max(p.x, s.x);
      const h = Math.min(p.y + p.h, s.y + s.h) - Math.max(p.y, s.y);
      return w > 0 && h > 0 && w * h > 0.5 * p.w * p.h;
    });
    const { textColour, ...bare } = p;
    const deck = said ?? textColour;
    const { textColour: _, ...own } = p.deckColours ?? {};
    const ink = under && (deck && contrast(deck, under.fill) >= 2 ? deck : contrast("#FFFFFF", under.fill) >= 4.5 ? "#FFFFFF" : "#000000");
    return { ...bare, ...(ink ? { textColour: ink } : {}), ...(p.deckColours ? { deckColours: { ...own, ...(ink ? { textColour: ink } : {}) } } : {}) };
  });

const findAllDeep = (el, name, out = []) => {
  for (const c of el?.children ?? []) {
    if (c.name === name) out.push(c);
    findAllDeep(c, name, out);
  }
  return out;
};
