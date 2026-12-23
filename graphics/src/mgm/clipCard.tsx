// Clip card (23 Dec 2026): something to look at while a sound clip plays. A title, a picture if there is one, and a meter
// that moves with the sound, which goes into the export with it (lib/renderer.mjs).
import React from "react";
import { Img, useCurrentFrame, useVideoConfig } from "../engine/index";
import { type Beat, itemAt, itemBeat, itemLeft, leaving, short, useBeats } from "./beats";
import { clipPlan } from "./clipPlan.mjs";
import { type Area, LayoutFrame, rise } from "./layouts";
import { meterBars, SOUND_FPS, unpackLevels } from "./meter.mjs";
import { type Animation, type CommonProps, cropView, fitText, FONT_SANS, inkA, inkOf, ramp, useNaturalSizes, wrapText } from "./shared";
import type { Crop } from "./templates";

export type ClipProps = CommonProps & {
  sound?: { url: string; seconds: number; levels: string; name?: string } | null;
  soundFrom?: number; // starts this far into the clip
  soundFor?: number | null; // only this much of it
  title?: string;
  detail?: string; // a line under it: who it's by, or where it's from
  pictures?: string[]; // one: a list, as the other graphics keep theirs
  crops?: (Crop | null)[];
  arrange?: "beside" | "under"; // the words beside the picture, or under it
  meter?: boolean;
  animation?: Animation;
};

const BIG = { width: 900, height: 220, bars: 41, gap: 10 };
const SMALL = { width: 560, height: 110, bars: 29, gap: 8 };
type Box = { x: number; y: number; w: number; h: number };

/** Where everything goes in its area. */
export const clipLayout = (p: ClipProps, natural: { w: number; h: number } | null, area: Pick<Area, "width" | "height" | "u">) => {
  const { width: w, height: h, u } = area;
  const src = p.pictures?.[0];
  const k = p.crops?.[0] ?? { t: 0, r: 0, b: 0, l: 0 };
  const aspect = natural?.w && natural.h ? (natural.w * (1 - k.l - k.r)) / (natural.h * (1 - k.t - k.b)) : 1;
  const beside = !!src && (p.arrange ?? "beside") === "beside";
  const m = p.meter === false ? null : src ? SMALL : BIG;
  const mh = m ? m.height * u : 0;
  const title = (p.title ?? "").trim();
  const detail = (p.detail ?? "").trim();
  // The picture's most: half the width beside words, or what's left above them.
  const pic: Box | null = !src ? null : (() => {
    const [mw, most] = beside ? [title || detail || m ? w * 0.5 : w, h] : [w, h * (title || detail ? 0.6 : m ? 0.78 : 1)];
    const s = Math.min(mw / aspect, most);
    return { x: 0, y: 0, w: s * aspect, h: s };
  })();
  const gap = 90 * u;
  const wordsW = beside ? w - pic!.w - gap : w;
  const most = beside ? h * 0.55 : pic ? h - pic.h - mh - 120 * u : h * 0.5;
  const size = title ? Math.round(fitText([title], wordsW, most * (detail ? 0.6 : 1), (beside ? 84 : pic ? 60 : 110) * u * p.textScale, { lineHeight: 1.12, gapEm: 0, min: 24 * u })) : 0;
  const small = Math.round(Math.min(44 * u * p.textScale, size ? size * 0.7 : Infinity));
  const lines = title ? wrapText(title, wordsW, size) : [];
  const under = detail ? wrapText(detail, wordsW, small).slice(0, 3) : [];
  const titleH = lines.length * size * 1.12;
  const underH = under.length ? under.length * small * 1.25 + (titleH ? 20 * u : 0) : 0;
  const meterGap = m && (titleH || underH || (pic && !beside)) ? (pic ? 44 : 80) * u : 0;
  const wordsH = titleH + underH + meterGap + mh;
  const picGap = pic && !beside && (titleH || underH) ? 36 * u : 0;
  const total = pic && !beside ? pic.h + picGap + wordsH : wordsH;
  if (pic) Object.assign(pic, beside ? { x: wordsH ? 0 : (w - pic.w) / 2, y: (h - pic.h) / 2 } : { x: (w - pic.w) / 2, y: (h - total) / 2 });
  const top = pic && !beside ? pic.y + pic.h + picGap : (h - wordsH) / 2;
  const x = beside ? pic!.w + gap : 0;
  return { pic, src, beside, size, small, lines, under, x, top, wordsW, titleH, underH, meter: m && { ...m, x: beside ? x : (w - m.width * u) / 2, y: top + titleH + underH + meterGap } };
};

const ClipContent: React.FC<{ p: ClipProps; area: Area }> = ({ p, area }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { u } = area;
  const src = p.pictures?.[0];
  const [natural] = useNaturalSizes(src ? [`${p.assetBase}${src}`] : []);
  const at = clipLayout(p, natural ?? null, area);
  const plan = clipPlan(p);
  const levels = React.useMemo(() => unpackLevels(p.sound?.levels), [p.sound?.levels]);
  // The level a frame is at, in the clip's own time.
  const t = frame / fps - plan.at;
  const quiet = t < 0 || t >= plan.long;
  const bars = at.meter ? meterBars(quiet ? [] : levels, quiet ? 0 : Math.floor((plan.from + t) * SOUND_FPS + 1e-6), at.meter) : [];
  const wordsAt = itemAt(p.itemTimes, "title", area.start);
  const centred = !at.beside;
  useBeats([
    ...(at.lines.length ? [{ at: wordsAt, label: short(p.title ?? ""), kind: "note", ...itemBeat(p.itemTimes, "title") } as Beat] : []),
    ...(plan.long ? [{ at: plan.at, label: "The clip starts", kind: "note" } as Beat] : []),
  ]);
  return (
    <div style={{ position: "relative", width: area.width, height: area.height, fontFamily: FONT_SANS, color: inkOf(p.colour) }}>
      {!at.lines.length && !src && !p.sound && (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44 * u, opacity: 0.7 }}>Choose a clip</div>
      )}
      {at.pic && src && (
        <div style={{ position: "absolute", left: at.pic.x, top: at.pic.y, width: at.pic.w, height: at.pic.h, lineHeight: 0, boxShadow: `0 ${18 * u}px ${60 * u}px rgba(0,0,0,0.45)` }}>
          <Img src={`${p.assetBase}${src}`} style={{ display: "block", width: "100%", height: "100%", ...cropView(p.crops?.[0]) }} />
        </div>
      )}
      <div style={{ position: "absolute", left: at.x, top: at.top, width: at.wordsW, textAlign: centred ? "center" : "left", ...leaving(rise(ramp(frame, fps, wordsAt, 0.6), u), itemLeft(p.itemTimes, "title", frame, fps)) }}>
        {at.lines.map((l, i) => (
          <div key={i} style={{ fontSize: at.size, fontWeight: 700, lineHeight: 1.12 }}>{l}</div>
        ))}
        {at.under.length > 0 && (
          <div style={{ paddingTop: at.lines.length ? 20 * u : 0, color: inkA(p.colour, 0.85), fontSize: at.small, fontWeight: 500, lineHeight: 1.25 }}>
            {at.under.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        )}
      </div>
      {at.meter && (p.sound || at.lines.length > 0 || src) && (
        <div style={{ position: "absolute", left: at.meter.x, top: at.meter.y, width: at.meter.width * u, height: at.meter.height * u, opacity: 0.85 }}>
          {bars.map((b: { x: number; y: number; w: number; h: number }, i: number) => (
            <div key={i} style={{ position: "absolute", left: b.x * u, top: b.y * u, width: b.w * u, height: b.h * u, borderRadius: (b.w * u) / 2, background: inkOf(p.colour) }} />
          ))}
        </div>
      )}
    </div>
  );
};

export const ClipCard: React.FC<ClipProps> = (p) => (
  <LayoutFrame {...p} layout="full">
    {(area) => <ClipContent p={p} area={area} />}
  </LayoutFrame>
);
