// The podcast video's own parts (18 Dec 2026; podcastPlan.mjs puts them together): the background that loops, the
// intro (the episode's picture, then shrinking to a corner) and the end card (what to do next, with a QR code).
// The cards in between are the app's own Quote, Lower third and Text graphics. These aren't graphics people pick:
// they're kept out of GRAPHICS and only the render page and the Podcast workspace draw them.
import React from "react";
import qrcode from "qrcode-generator";
import { useBrand } from "../brand";
import { AbsoluteFill, FrameProvider, Img, interpolate, useCurrentFrame, useVideoConfig } from "../engine/index";
import { brandLogoSrc, brandLogoView } from "./logos";
import { BackgroundMotion } from "./podcastMotion";
import type { CaptionChunk } from "./podcastShort.mjs";
import { METER, meterBars } from "./meter.mjs";
import type { ReelQuote } from "./podcastReel.mjs";
import { GRAPHICS, upgradeProps } from "./registry";
import { BrandFill, type CommonProps, cropView, EASE_IN_OUT, FONT_SANS, inkA, inkOf, onWhite, ramp } from "./shared";

export type PodcastLook = CommonProps & { artwork?: string; motion?: string };
export type PodcastIntroProps = PodcastLook & { title?: string; cornerOnly?: boolean; backdrop?: boolean }; // backdrop: on the background (the thumbnail)
export type PodcastEndProps = PodcastLook & { headline?: string; url?: string; qr?: boolean };

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const asset = (base: string, url: string) => (/^(https?:|data:)/.test(url) ? url : `${base}${url}`);

/**
 * The brand background, with something moving on it (`motion`, podcastMotion.tsx). Every motion repeats a whole
 * number of times in the graphic's length, so its last frame leads straight back to its first and it loops without
 * a seam.
 */
export const PodcastBackground: React.FC<PodcastLook> = (p) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill>
      <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={false} />
      <BackgroundMotion motion={p.motion} colour={p.colour} t={frame / durationInFrames} width={width} height={height} u={Math.max(width, height) / 1920} />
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

/** One caption on the long video: up to two lines, centred, sitting on the bottom of its strip (CAPTIONS). */
export const CaptionText: React.FC<{ text: string; colour: string; textScale?: number }> = ({ text, colour, textScale = 1 }) => (
  <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
    <div
      style={{
        maxWidth: "100%",
        textAlign: "center",
        fontFamily: FONT_SANS,
        fontWeight: 600,
        fontSize: 46 * textScale,
        lineHeight: 1.25,
        color: inkOf(colour),
        textWrap: "balance",
        display: "-webkit-box",
        WebkitLineClamp: 2,
        WebkitBoxOrient: "vertical",
        overflow: "hidden",
      }}
    >
      {text}
    </div>
  </div>
);

/** Every caption of an episode, one a frame (frame k is caption k), drawn once for export into a clear strip. */
export const PodcastCaptions: React.FC<{ colour: string; textScale?: number; lines?: string[] }> = ({ colour, textScale, lines = [] }) => {
  const frame = useCurrentFrame();
  const text = lines[frame];
  return <AbsoluteFill>{text ? <CaptionText text={text} colour={colour} textScale={textScale} /> : null}</AbsoluteFill>;
};

export type PodcastShortProps = PodcastLook & { episode?: string; title?: string; url?: string; chunks?: CaptionChunk[]; levels?: number[] | null };

/** Where things sit on a short, at 1080 × 1920: all inside what Shorts, Reels and TikTok leave clear of their own
 * buttons and captions (about 220 at the top and 400 at the bottom). */
export const SHORT_LAYOUT = { picture: { top: 230, size: 240 }, episode: 500, title: 640, captions: 1070, meter: 1330, footer: 1450 };
const SHORT_METER = { ...METER, width: 520, height: 96, bars: 25, gap: 10 };

/**
 * A short (podcastShort.mjs): the episode's picture and name at the top, the short's title, then the words as
 * they're said, a few at a time with the word being said marked, the audio meter, and where the full episode is.
 * On the moving background, the whole thing drawn by Chrome (it's at most 90 seconds).
 */
export const PodcastShort: React.FC<PodcastShortProps> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const k = width / 1080;
  const ts = p.textScale ?? 1;
  const ink = inkOf(p.colour);
  const pic = usePicture(p);
  const t = frame / fps;
  const L = SHORT_LAYOUT;
  const chunks = p.chunks ?? [];
  const chunk = chunks.find((c) => t >= c.at && t < c.end);
  const since = chunk ? t - chunk.at : 0;
  const pop = chunk ? interpolate(since, [0, 0.15], [0, 1], { ...clamp, easing: EASE_IN_OUT }) : 0;
  const picH = L.picture.size * k;
  const bars = p.levels ? meterBars(p.levels, frame, SHORT_METER) : null;
  const url = (p.url ?? "").trim();
  const centred: React.CSSProperties = { position: "absolute", left: 90 * k, right: 90 * k, textAlign: "center", fontFamily: FONT_SANS, color: ink };
  const clampLines = (n: number): React.CSSProperties => ({ display: "-webkit-box", WebkitLineClamp: n, WebkitBoxOrient: "vertical", overflow: "hidden" });
  // The background moves as on the long video: its own 20-second loop, whatever the short's length.
  const loop = 20 * fps;
  return (
    <AbsoluteFill>
      <FrameProvider value={{ frame: frame % loop, fps, durationInFrames: loop, width, height }}>
        <PodcastBackground {...p} />
      </FrameProvider>
      {pic && <Picture pic={pic} w={picH * pic.aspect} h={picH} u={k} style={{ left: (width - picH * pic.aspect) / 2, top: L.picture.top * k }} />}
      {p.episode && <div style={{ ...centred, top: L.episode * k, fontWeight: 600, fontSize: 40 * k * ts, lineHeight: 1.2, color: inkA(p.colour, 0.85), ...clampLines(2) }}>{p.episode}</div>}
      {p.title && <div style={{ ...centred, top: L.title * k, fontWeight: 700, fontSize: 66 * k * ts, lineHeight: 1.12, ...clampLines(4) }}>{p.title}</div>}
      {chunk && (
        <div
          style={{
            ...centred,
            top: L.captions * k,
            transform: `translateY(-50%) scale(${0.94 + 0.06 * pop})`,
            opacity: pop,
            fontWeight: 800,
            fontSize: 80 * k * ts,
            lineHeight: 1.18,
          }}
        >
          {chunk.words.map((w, i) => {
            const now = t >= w.at && (t < w.end || i === chunk.words.length - 1);
            const said = t >= w.at;
            return (
              <React.Fragment key={i}>
                {i > 0 && " "}
                <span
                  style={{
                    padding: "0 0.16em",
                    margin: "0 -0.16em",
                    borderRadius: "0.18em",
                    background: now ? inkA(p.colour, 0.2) : "transparent",
                    color: said ? ink : inkA(p.colour, 0.5),
                    boxDecorationBreak: "clone",
                    WebkitBoxDecorationBreak: "clone",
                  }}
                >
                  {w.text}
                </span>
              </React.Fragment>
            );
          })}
        </div>
      )}
      {bars && (
        <div style={{ position: "absolute", left: (width - SHORT_METER.width * k) / 2, top: L.meter * k, width: SHORT_METER.width * k, height: SHORT_METER.height * k, opacity: 0.6 }}>
          {bars.map((b, i) => (
            <div key={i} style={{ position: "absolute", left: b.x * k, top: b.y * k, width: b.w * k, height: b.h * k, borderRadius: (b.w * k) / 2, background: ink }} />
          ))}
        </div>
      )}
      <div style={{ ...centred, top: L.footer * k, fontWeight: 600, fontSize: 34 * k * ts, color: inkA(p.colour, 0.75) }}>
        {url ? `Full episode: ${shownUrl(url)}` : "Listen to the full episode"}
      </div>
    </AbsoluteFill>
  );
};

export type PodcastReelProps = PodcastLook & { quotes?: ReelQuote[]; endStart?: number; loopFrames?: number; headline?: string; url?: string; qr?: boolean };

/** One part of the reel at its own frame, as it's drawn alone. */
const At: React.FC<{ frame: number; frames: number; children: React.ReactNode }> = ({ frame, frames, children }) => {
  const { fps, width, height } = useVideoConfig();
  return <FrameProvider value={{ frame, fps, durationInFrames: frames, width, height }}>{children}</FrameProvider>;
};

/**
 * The quote reel (podcastReel.mjs): the episode's picture in the corner, its quotes one at a time, large (the app's
 * Quote graphic, each fading in from the background and out to it), then the end card, faded in and out, so the
 * last frame leads back to the first. The background goes round a whole number of times (`loopFrames` each).
 */
export const PodcastReel: React.FC<PodcastReelProps> = (p) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const loop = p.loopFrames || durationInFrames;
  const quotes = p.quotes ?? [];
  const endStart = p.endStart ?? durationInFrames;
  const endFrames = Math.max(1, durationInFrames - endStart);
  const quote = quotes.find((q) => frame >= q.start && frame < q.start + q.frames);
  const fade = Math.round(0.7 * fps);
  const endIn = interpolate(frame - endStart, [0, fade], [0, 1], { ...clamp, easing: EASE_IN_OUT });
  const endOut = interpolate(frame, [durationInFrames - fade, durationInFrames - 1], [1, 0], { ...clamp, easing: EASE_IN_OUT });
  const look = { colour: p.colour, backgroundStyle: p.backgroundStyle, assetBase: p.assetBase, fps };
  return (
    <AbsoluteFill>
      <At frame={frame % loop} frames={loop}>
        <PodcastBackground {...p} />
      </At>
      <At frame={0} frames={1}>
        <PodcastIntro {...p} title="" cornerOnly durationInSeconds={1 / fps} />
      </At>
      {quote && (
        <At frame={frame - quote.start} frames={quote.frames}>
          <GRAPHICS.quote.component
            {...GRAPHICS.quote.defaults}
            {...upgradeProps("quote", {
              ...look,
              durationInSeconds: quote.frames / fps,
              animation: "inOut",
              quote: quote.text,
              attribution: quote.attribution,
              role: quote.role,
              layout: "full",
              backdrop: "footage",
              textEdge: "none",
              reveal: "whole",
              textScale: p.textScale,
            })}
          />
        </At>
      )}
      {frame >= endStart && (
        <AbsoluteFill style={{ opacity: Math.min(endIn, endOut) }}>
          <At frame={frame - endStart} frames={endFrames}>
            <PodcastEnd {...p} durationInSeconds={endFrames / fps} />
          </At>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

/** The parts the render page can draw that aren't graphics people pick, with their defaults. */
export const PODCAST_PARTS: Record<string, { component: React.FC<any>; defaults: Record<string, any> }> = {
  podcastBackground: { component: PodcastBackground, defaults: { fps: 30, durationInSeconds: 20, colour: "midnight", backgroundStyle: "gradient", textScale: 1, assetBase: "" } },
  podcastIntro: { component: PodcastIntro, defaults: { fps: 30, durationInSeconds: 6, colour: "midnight", backgroundStyle: "gradient", textScale: 1, assetBase: "", artwork: "", title: "" } },
  podcastShort: {
    component: PodcastShort,
    defaults: { fps: 30, durationInSeconds: 30, colour: "midnight", backgroundStyle: "gradient", motion: "glow", textScale: 1, assetBase: "", artwork: "", episode: "", title: "", url: "", chunks: [], levels: null },
  },
  podcastReel: {
    component: PodcastReel,
    defaults: { fps: 30, durationInSeconds: 10, colour: "midnight", backgroundStyle: "gradient", motion: "glow", textScale: 1.4, assetBase: "", artwork: "", quotes: [], endStart: 0, loopFrames: 0, headline: "", url: "", qr: true },
  },
  podcastCaptions: { component: PodcastCaptions, defaults: { fps: 30, durationInSeconds: 1, colour: "midnight", textScale: 1, lines: [] } },
  podcastEnd: { component: PodcastEnd, defaults: { fps: 30, durationInSeconds: 15, colour: "midnight", backgroundStyle: "gradient", textScale: 1, assetBase: "", artwork: "", headline: "", url: "", qr: true } },
};

export const isPodcastPart = (type: string) => Object.prototype.hasOwnProperty.call(PODCAST_PARTS, type);
