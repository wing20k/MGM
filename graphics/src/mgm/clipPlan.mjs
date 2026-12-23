// When a clip card's sound plays (23 Dec 2026): after its way in, for as long as the clip (or the part of it chosen), then
// its way out. Plain JavaScript, so the server mixes the sound in exactly where the card's meter moves.

/** In seconds: `at` the sound starts, `from` that far into the clip, for `long`; `needs`: the card's whole length. */
export const clipPlan = (p) => {
  const a = p?.animation ?? "inOut";
  const at = a === "inOut" || a === "in" ? 0.5 : 0;
  const out = a === "inOut" || a === "out" ? 0.5 : 0;
  const all = Math.max(0, Number(p?.sound?.seconds) || 0);
  const from = Math.min(Math.max(0, Number(p?.soundFrom) || 0), Math.max(0, all - 0.1));
  const long = Math.min(all - from, Number(p?.soundFor) > 0 ? Number(p.soundFor) : Infinity);
  return { at, from, long, out, needs: long > 0 ? Math.ceil((at + long + out) * 100 - 1e-6) / 100 : 0 };
};
