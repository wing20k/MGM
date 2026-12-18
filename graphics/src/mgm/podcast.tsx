// The podcast video's own parts (18 Dec 2026; podcastPlan.mjs puts them together): the background that loops, the
// intro (the episode's picture, then shrinking to a corner) and the end card (what to do next, with a QR code).
// The cards in between are the app's own Quote, Lower third and Text graphics. These aren't graphics people pick:
// they're kept out of GRAPHICS and only the render page and the Podcast workspace draw them.
import React from "react";
import qrcode from "qrcode-generator";
import { useBrand } from "../brand";
import { AbsoluteFill, Img, interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { brandLogoSrc, brandLogoView } from "./logos";
import { BrandFill, type CommonProps, cropView, EASE_IN_OUT, FONT_SANS, inkA, inkOf, onWhite, ramp } from "./shared";

export type PodcastLook = CommonProps & { artwork?: string };
export type PodcastIntroProps = PodcastLook & { title?: string; cornerOnly?: boolean; backdrop?: boolean }; // backdrop: on the background (the thumbnail)
export type PodcastEndProps = PodcastLook & { headline?: string; url?: string; qr?: boolean };

const TAU = Math.PI * 2;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const asset = (base: string, url: string) => (/^(https?:|data:)/.test(url) ? url : `${base}${url}`);

/**
 * The brand background with three soft shapes drifting slowly. Every motion repeats a whole number of times in the
 * graphic's length, so its last frame leads straight back to its first and it loops without a seam.
 */
export const PodcastBackground: React.FC<PodcastLook> = (p) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const u = width / 1920;
  const t = frame / durationInFrames; // 0 → 1 over the loop
  const blobs = [
    { cx: 0.22, cy: 0.3, ax: 0.08, ay: 0.06, kx: 1, ky: 1, ph: 0, size: 1100, a: 0.07 },
    { cx: 0.78, cy: 0.72, ax: 0.07, ay: 0.08, kx: 1, ky: 2, ph: 0.35, size: 1300, a: 0.06 },
    { cx: 0.6, cy: 0.18, ax: 0.1, ay: 0.05, kx: 2, ky: 1, ph: 0.7, size: 800, a: 0.05 },
  ];
  return (
    <AbsoluteFill>
      <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={false} />
      {blobs.map((b, i) => {
        const x = (b.cx + b.ax * Math.cos(TAU * (t * b.kx + b.ph))) * width;
        const y = (b.cy + b.ay * Math.sin(TAU * (t * b.ky + b.ph))) * height;
        const s = b.size * u * (1 + 0.06 * Math.sin(TAU * (t + b.ph)));
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x - s / 2,
              top: y - s / 2,
              width: s,
              height: s,
              borderRadius: "50%",
              background: `radial-gradient(circle, ${inkA(p.colour, b.a)} 0%, ${inkA(p.colour, 0)} 70%)`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

/** The episode's picture, or the brand's logo if there's none, drawn in a box of `w` × `h`, with its own shape. */
const usePicture = (p: PodcastLook) => {
  const brand = useBrand();
  if (p.artwork) return { url: asset(p.assetBase, p.artwork), aspect: 1, crop: null, card: true };
  const view = brandLogoView(brandLogoSrc("primary"), onWhite(p.colour), p.assetBase, brand);
  return view ? { url: view.url, aspect: view.aspect, crop: view.crop, card: false } : null;
};

const Picture: React.FC<{ pic: NonNullable<ReturnType<typeof usePicture>>; w: number; h: number; u: number; style?: React.CSSProperties }> = ({ pic, w, h, u, style }) => (
  <div
    style={{
      position: "absolute",
      width: w,
      height: h,
      overflow: "hidden",
      borderRadius: pic.card ? Math.max(6 * u, w * 0.045) : 0,
      boxShadow: pic.card ? `0 ${w * 0.03}px ${w * 0.09}px rgba(0,0,0,0.28)` : undefined,
      ...style,
    }}
  >
    <Img src={pic.url} style={{ display: "block", width: "100%", height: "100%", objectFit: pic.card ? "cover" : "fill", ...cropView(pic.crop) }} />
  </div>
);

/** Where the picture sits in the corner at the end of the intro, and how big, at 1080p. */
export const CORNER = { size: 150, margin: 48 };

/**
 * The intro, over the background: the picture comes in large in the middle with the episode's title under it, then
 * the title goes and the picture shrinks into the top right corner, where it stays for the rest of the video (the
 * plan holds the last frame, `cornerOnly`).
 */
export const PodcastIntro: React.FC<PodcastIntroProps> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const u = width / 1920;
  const pic = usePicture(p);
  const D = p.cornerOnly ? 0 : durationInFrames / fps;
  const sec = frame / fps;
  const big = 500 * u;
  const title = p.cornerOnly ? "" : (p.title ?? "").trim();
  const titleSize = 58 * u * (p.textScale ?? 1);
  // Shrinking to the corner over the last 1.6 s, done 0.3 s before the end.
  const go = p.cornerOnly ? 1 : interpolate(sec, [D - 1.9, D - 0.3], [0, 1], { ...clamp, easing: EASE_IN_OUT });
  const come = p.cornerOnly ? 1 : ramp(frame, fps, 0, 0.9);
  const titleIn = p.cornerOnly ? 0 : ramp(frame, fps, 0.4, 0.9) * (1 - interpolate(sec, [D - 2.3, D - 1.8], [0, 1], clamp));
  if (!pic) return null;
  const bigH = big / Math.max(pic.aspect, 1);
  const bigW = bigH * pic.aspect;
  const small = CORNER.size * u;
  const smallH = small / Math.max(pic.aspect, 1);
  const smallW = smallH * pic.aspect;
  // Big: centred, a little above the middle to leave room for the title.
  const bigX = (width - bigW) / 2;
  const bigY = (height - bigH) / 2 - (title ? titleSize * 0.9 : 0);
  const cornerX = width - CORNER.margin * u - smallW;
  const cornerY = CORNER.margin * u;
  const w = bigW + (smallW - bigW) * go;
  const h = bigH + (smallH - bigH) * go;
  const scaleIn = 0.92 + 0.08 * come;
  return (
    <AbsoluteFill>
      {p.backdrop && <PodcastBackground {...p} />}
      <Picture
        pic={pic}
        w={w}
        h={h}
        u={u}
        style={{
          left: bigX + (cornerX - bigX) * go,
          top: bigY + (cornerY - bigY) * go,
          opacity: come,
          transform: `scale(${scaleIn})`,
        }}
      />
      {title && (
        <div
          style={{
            position: "absolute",
            left: width * 0.1,
            right: width * 0.1,
            top: bigY + bigH + 48 * u,
            textAlign: "center",
            fontFamily: FONT_SANS,
            fontWeight: 700,
            fontSize: titleSize,
            lineHeight: 1.15,
            color: inkOf(p.colour),
            opacity: titleIn,
            translate: `0 ${(1 - titleIn) * 20 * u}px`,
          }}
        >
          {title}
        </div>
      )}
    </AbsoluteFill>
  );
};

/** The QR code's dark squares as one path, in modules, and how many modules across it is (with no quiet zone). */
export const qrPath = (text: string) => {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.isDark(r, c)) {
        c++;
        continue;
      }
      const from = c;
      while (c < n && qr.isDark(r, c)) c++;
      d += `M${from} ${r}h${c - from}v1h${from - c}z`;
    }
  }
  return { d, n };
};

/** A URL as people read it: without https:// or a trailing slash. */
export const shownUrl = (url: string) => url.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");

/** The end card, on the brand background: the headline and the address, and a QR code for it on a white card. */
export const PodcastEnd: React.FC<PodcastEndProps> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const u = width / 1920;
  const ts = p.textScale ?? 1;
  const ink = inkOf(p.colour);
  const pic = usePicture(p);
  const url = (p.url ?? "").trim();
  const qr = React.useMemo(() => (p.qr && url ? qrPath(url) : null), [p.qr, url]);
  const step = (k: number) => {
    const a = ramp(frame, fps, 0.2 + k * 0.25, 0.8);
    return { opacity: a, translate: `0 ${(1 - a) * 30 * u}px` };
  };
  const qrSize = 420 * u;
  const textW = qr ? width * 0.5 : width * 0.8;
  const left = qr ? width * 0.09 : (width - textW) / 2;
  const align = qr ? "left" : "center";
  const picH = 170 * u;
  return (
    <AbsoluteFill>
      <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={false} />
      <div style={{ position: "absolute", left, width: textW, top: 0, bottom: 0, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: qr ? "flex-start" : "center", textAlign: align, fontFamily: FONT_SANS, color: ink }}>
        {pic && (
          <div style={{ position: "relative", width: picH * pic.aspect, height: picH, marginBottom: 56 * u, ...step(0) }}>
            <Picture pic={pic} w={picH * pic.aspect} h={picH} u={u} style={{ left: 0, top: 0 }} />
          </div>
        )}
        {p.headline?.trim() && <div style={{ fontWeight: 700, fontSize: 84 * u * ts, lineHeight: 1.1, ...step(1) }}>{p.headline.trim()}</div>}
        {url && <div style={{ fontWeight: 600, fontSize: 50 * u * ts, lineHeight: 1.2, marginTop: 36 * u, color: inkA(p.colour, 0.85), overflowWrap: "anywhere", ...step(2) }}>{shownUrl(url)}</div>}
      </div>
      {qr && (
        <div
          style={{
            position: "absolute",
            right: width * 0.09,
            top: (height - qrSize) / 2,
            width: qrSize,
            height: qrSize,
            padding: qrSize * 0.08,
            boxSizing: "border-box",
            background: "#FFFFFF",
            borderRadius: 24 * u,
            boxShadow: "0 12px 40px rgba(0,0,0,0.25)",
            ...step(2),
          }}
        >
          <svg viewBox={`0 0 ${qr.n} ${qr.n}`} width="100%" height="100%" shapeRendering="crispEdges" style={{ display: "block" }}>
            <path d={qr.d} fill="#000000" />
          </svg>
        </div>
      )}
    </AbsoluteFill>
  );
};

/** The parts the render page can draw that aren't graphics people pick, with their defaults. */
export const PODCAST_PARTS: Record<string, { component: React.FC<any>; defaults: Record<string, any> }> = {
  podcastBackground: { component: PodcastBackground, defaults: { fps: 30, durationInSeconds: 20, colour: "midnight", backgroundStyle: "gradient", textScale: 1, assetBase: "" } },
  podcastIntro: { component: PodcastIntro, defaults: { fps: 30, durationInSeconds: 6, colour: "midnight", backgroundStyle: "gradient", textScale: 1, assetBase: "", artwork: "", title: "" } },
  podcastEnd: { component: PodcastEnd, defaults: { fps: 30, durationInSeconds: 15, colour: "midnight", backgroundStyle: "gradient", textScale: 1, assetBase: "", artwork: "", headline: "", url: "", qr: true } },
};

export const isPodcastPart = (type: string) => Object.prototype.hasOwnProperty.call(PODCAST_PARTS, type);
