// Custom: drawn motion from code your own chatbot writes, for what the app's graphics and the
// Slide Rebuilder's moves can't do (a volcano erupting, a line being sketched). The app draws
// the brand: the background (or none, over footage), the logo and an optional title; the code
// only draws inside the area under the title (or, straight over footage, the whole frame), one
// frame at a time, sealed off from everything else (see customSandbox.ts).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, getRemotionEnvironment, useCurrentFrame, useVideoConfig } from "../engine/index";
import { paletteById } from "./colours";
import { SANDBOX_PAGE } from "./customSandbox";
import { outBeat, useBeats } from "./beats";
import { type Area, areaStart, FULL_AREA, LayoutFrame, rise } from "./layouts";
import { type Animation, colourById, type CommonProps, FONT_SANS, fontSans, inkOf, moves, onWhite, ramp, titleBlock, TitleLines } from "./shared";

/** What's said while it's on screen, for the prompt. `pieces`: seconds from its start, and the words. `off`: left out of it.
 * For keeping up with the cut: each of the `words`, the timeline's `frame` they count from, and the code's own `moments`. */
export type Heard = {
  text: string;
  pieces: { at: number; words: string }[];
  off?: boolean;
  words?: [at: number, word: string][];
  frame?: number;
  moments?: { key: string; label: string; at: number }[];
};
export type CustomProps = CommonProps & {
  title?: string;
  description?: string; // what was asked for: goes in the prompt
  heard?: Heard; // from a script: goes in the prompt too, to time it by
  code?: string; // the chatbot's drawing function
  pictures?: string[]; // handed to the code, and attached to the chat
  // A photo set: many interchangeable photos (screen grabs for a wall, say), made small as they
  // came in, handed to the code as info.photos. Never attached to the chat: the prompt says how
  // many there are and their shape.
  photos?: string[];
  backdrop?: "brand" | "footage";
  animation?: Animation;
  codeSettings?: Record<string, unknown> | null; // the editor's changes to the code's own settings, by name
  // Free rein: the code paints a whole scene of its own (sky, colours, light), shown as a card
  // with rounded corners on the brand background or over footage. Off (older graphics), it
  // draws on the background in the brand's colours.
  freeRein?: boolean;
  // Free rein over footage with no card: the code's canvas is the whole frame, see-through
  // wherever it doesn't draw (a drawing on a lightboard shot, labels on footage).
  noCard?: boolean;
};

/** Free rein drawn straight over footage: no card, and the canvas is the whole frame. */
export const straightOver = (p: Pick<CustomProps, "freeRein" | "backdrop" | "noCard">) => !!p.freeRein && p.backdrop === "footage" && !!p.noCard;

/** One thing the code lets be changed, from its `settings` list. */
export type CodeSetting = {
  key: string;
  kind: "size" | "place" | "words" | "colour" | "seconds" | "number";
  label: string;
  value: number | string | [number, number];
  min?: number;
  max?: number;
};

/** Seconds settings at or past the end (a moment the graphic never reaches, or a length
 *  longer than it: the code's list doesn't say which), with the value in use. Usually the
 *  graphic's length left shorter than the code was written for. */
export const lateTimes = (list: CodeSetting[], changes: Record<string, unknown>, duration: number) =>
  list
    .filter((s) => s.kind === "seconds")
    .map((s) => ({ label: s.label, at: Number(changes[s.key] ?? s.value) }))
    .filter((s) => Number.isFinite(s.at) && s.at >= duration);

/** What the code is told about the frame, besides its size and the moment. */
export type DrawInfo = {
  duration: number;
  u: number; // canvas pixels per 1080p pixel
  colours: { background: string | null; ink: string; brand: string[] };
  font: string; // a CSS font family from the active brand profile
  overFootage: boolean;
  textScale: number; // Text size, under Look: every font the code sets is scaled by it
};

export type CodeProblem = { message: string; line?: number; at?: number };

// The form listens for these, to show what went wrong and offer it to the chatbot.
export const CODE_EVENT = "mgm-custom-code";
const tell = (problem: CodeProblem | null) => {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(CODE_EVENT, { detail: problem }));
};

// And for these: the settings the code declares, once it's started. The last ones are kept,
// with the code they came from, for a form that opens after the preview has started it.
export const SETTINGS_EVENT = "mgm-custom-settings";
export let lastSettings: { code: string; list: CodeSetting[] } | null = null;
const tellSettings = (code: string, list: CodeSetting[]) => {
  lastSettings = { code, list };
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: lastSettings }));
};

export const FRAME_LIMIT_MS = 4000; // longer than any sensible frame, even a 4K one
export const FREE_REIN_LIMIT_MS = 10000; // a whole painted scene at 4K, with blur and glow, takes longer

type Waiting = { resolve: (b: ImageBitmap) => void; reject: (p: CodeProblem) => void; timer: ReturnType<typeof setTimeout> };

/** A picture as pixels for the code. Loaded as a picture, not fetched: an export's page is on
 *  another address from the app's. */
const loadPicture = async (url: string) => {
  const img = new Image();
  img.crossOrigin = "anonymous"; // with the server's permission, so its pixels can be handed on
  img.src = url;
  await img.decode().catch(() => {
    throw { message: `A picture couldn't be loaded (${url.split("/").pop()}).` } as CodeProblem;
  });
  // A drawing (SVG) has no pixels of its own: it's drawn 2048 across its longest side.
  const svg = /\.svg(\?|$)/i.test(url);
  let bitmap: ImageBitmap;
  if (svg) {
    const k = 2048 / Math.max(1, img.naturalWidth, img.naturalHeight);
    const c = document.createElement("canvas");
    c.width = Math.round((img.naturalWidth || 150) * k);
    c.height = Math.round((img.naturalHeight || 150) * k);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    bitmap = await createImageBitmap(c);
  } else bitmap = await createImageBitmap(img);
  return { bitmap, width: bitmap.width, height: bitmap.height };
};

/** The sandboxed frame and its Worker, started with `code` and the pictures. The form's
 *  flash check runs one of its own (ui/FlashCheck.tsx). */
export class Runner {
  private waiting = new Map<number, Waiting>();
  private next = 1;
  private started: Promise<void> | null = null;
  private loaded: Promise<void>;
  private onLoaded!: () => void;
  private onReady: ((p: CodeProblem | null) => void) | null = null;
  settings: CodeSetting[] = [];

  constructor(private frame: HTMLIFrameElement) {
    this.loaded = new Promise((r) => (this.onLoaded = r));
    window.addEventListener("message", this.listen);
  }

  close() {
    window.removeEventListener("message", this.listen);
    for (const w of this.waiting.values()) clearTimeout(w.timer);
    this.waiting.clear();
  }

  private listen = (e: MessageEvent) => {
    if (e.source !== this.frame.contentWindow) return;
    const m = e.data;
    if (m?.kind === "loaded") this.onLoaded();
    else if (m?.kind === "ready") {
      this.settings = Array.isArray(m.settings) ? m.settings : [];
      this.onReady?.(null);
    }
    else if (m?.kind === "frame") this.settle(m.id, (w) => w.resolve(m.bitmap));
    else if (m?.kind === "error") {
      const problem = { message: String(m.message), line: m.line };
      if (m.id) this.settle(m.id, (w) => w.reject(problem));
      else if (this.onReady) this.onReady(problem);
      else for (const id of [...this.waiting.keys()]) this.settle(id, (w) => w.reject(problem));
    }
  };

  private settle(id: number, f: (w: Waiting) => void) {
    const w = this.waiting.get(id);
    if (!w) return;
    clearTimeout(w.timer);
    this.waiting.delete(id);
    f(w);
  }

  private post(m: unknown, transfer: Transferable[] = []) {
    this.frame.contentWindow?.postMessage(m, "*", transfer);
  }

  start(code: string, urls: string[], photoUrls: string[] = []) {
    this.started = (async () => {
      // The frame may have loaded before this was listening: ask until it answers.
      const hello = setInterval(() => this.post({ kind: "hello" }), 100);
      this.post({ kind: "hello" });
      await this.loaded;
      clearInterval(hello);
      // Pictures go in as pixels, so the code never needs to fetch anything.
      const [pictures, photos] = await Promise.all([Promise.all(urls.map(loadPicture)), Promise.all(photoUrls.map(loadPicture))]);
      const problem = await new Promise<CodeProblem | null>((done) => {
        this.onReady = done;
        this.post({ kind: "start", code, pictures, photos }, [...pictures, ...photos].map((p) => p.bitmap));
      });
      this.onReady = null;
      if (problem) throw problem;
    })();
    this.started.catch(() => {});
    return this.started;
  }

  async draw(t: number, width: number, height: number, info: DrawInfo, settings: Record<string, unknown>, limit: number): Promise<ImageBitmap> {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        this.post({ kind: "stop" }); // a frame that never finishes: the Worker goes
        reject({ message: `A frame took more than ${limit / 1000} seconds to draw, so the code was stopped. It may loop forever, or draw far too much.` });
      }, limit);
      this.waiting.set(id, { resolve, reject, timer });
      (this.started ?? Promise.resolve()).then(
        () => this.post({ kind: "draw", id, t, width, height, info, settings }),
        (problem: CodeProblem) => this.settle(id, (w) => w.reject(problem)),
      );
    });
  }
}

/** The code's drawing, a frame at a time, at the export's full resolution. */
const CodeCanvas: React.FC<{ code: string; urls: string[]; photoUrls: string[]; width: number; height: number; info: DrawInfo; settings: Record<string, unknown>; limit: number }> = ({
  code,
  urls,
  photoUrls,
  width,
  height,
  info,
  settings,
  limit,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const rendering = getRemotionEnvironment().isRendering;
  // Exports draw at the page's pixels (twice for 4K); the preview, shown small, at 1080p's.
  const dpr = rendering ? (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1) : 1;
  const pw = Math.max(1, Math.round(width * dpr));
  const ph = Math.max(1, Math.round(height * dpr));
  const iframe = useRef<HTMLIFrameElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [runner, setRunner] = useState<Runner | null>(null);
  const [problem, setProblem] = useState<CodeProblem | null>(null);
  const urlKey = [...urls, "photos", ...photoUrls].join("\n");

  // A new runner for new code or pictures.
  useEffect(() => {
    if (!iframe.current) return;
    const r = new Runner(iframe.current);
    r.start(code, urls, photoUrls).then(() => tellSettings(code, r.settings), () => tellSettings(code, []));
    setRunner(r);
    setProblem(null);
    return () => r.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, urlKey]);

  const infoKey = JSON.stringify(info) + JSON.stringify(settings);
  useEffect(() => {
    if (!runner) return;
    let live = true;
    const handle = delayRender(`Drawing the custom code at ${t.toFixed(2)}s`, { timeoutInMilliseconds: limit * 3 });
    runner
      .draw(t, pw, ph, { ...info, u: info.u * dpr }, settings, limit)
      .then((bitmap) => {
        if (live && canvas.current) {
          const g = canvas.current.getContext("2d");
          g?.clearRect(0, 0, pw, ph);
          g?.drawImage(bitmap, 0, 0);
          setProblem(null);
          tell(null);
        }
        bitmap.close();
        continueRender(handle);
      })
      .catch((p: CodeProblem) => {
        const found = { ...p, at: t };
        if (live) setProblem(found);
        tell(found);
        // An export with broken code fails, saying why, rather than leaving gaps.
        if (rendering) cancelRender(new Error(`The custom code failed at ${t.toFixed(2)}s${p.line ? ` (line ${p.line})` : ""}: ${p.message}`));
        else continueRender(handle);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runner, t, pw, ph, infoKey, limit]);

  return (
    <>
      {/* A fresh frame for new code, so nothing from the last code is left in it. Not Remotion's
          IFrame: this one is never shown, and its own handshake holds the render. */}
      {/* eslint-disable-next-line @remotion/warn-native-media-tag */}
      <iframe key={`${code}\n${urlKey}`} ref={iframe} title="Custom code" sandbox="allow-scripts" srcDoc={SANDBOX_PAGE} style={{ display: "none" }} />
      <canvas ref={canvas} data-custom-code="" width={pw} height={ph} style={{ position: "absolute", left: 0, top: 0, width, height }} />
      {problem && !rendering && (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 40, textAlign: "center", fontFamily: FONT_SANS, fontSize: 30, color: "#fff", background: "rgba(120,20,20,0.75)" }}>
          The code failed{problem.line ? ` on line ${problem.line}` : ""}: {problem.message}
        </div>
      )}
    </>
  );
};

/** What the code is told about the graphic (`info`), `u` canvas pixels to a 1080p one. */
export const drawInfo = (p: Pick<CustomProps, "colour" | "backdrop" | "textScale">, duration: number, u: number): DrawInfo => {
  const overFootage = p.backdrop === "footage";
  return {
    duration,
    u,
    colours: {
      background: overFootage ? null : colourById(p.colour).hex,
      ink: inkOf(p.colour),
      brand: paletteById("brand").colours,
    },
    font: fontSans(),
    overFootage,
    textScale: p.textScale ?? 1,
  };
};

/** The area the code draws in, under any title, in 1080p pixels. */
export const customArea = (p: CustomProps, area: Pick<Area, "width" | "height" | "u">) => {
  const title = (p.title ?? "").trim();
  const t = titleBlock(title, area.width, area.u, p.textScale, 40);
  // Straight over footage, the canvas is the whole frame, with the title over it in its place.
  if (straightOver(p)) return { ...t, title, drawW: area.width / FULL_AREA.w, drawH: area.height / FULL_AREA.h };
  return { ...t, title, drawW: area.width, drawH: area.height - t.h };
};

const CustomContent: React.FC<{ p: CustomProps; area: Area; whole?: boolean }> = ({ p, area, whole }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { u } = area;
  const { size, lines, h: titleH, drawW, drawH } = customArea(p, area);
  const overFootage = p.backdrop === "footage";
  const info = useMemo(() => drawInfo(p, durationInFrames / fps, u), [durationInFrames, fps, u, p.colour, overFootage, p.textScale]);
  const code = (p.code ?? "").trim();
  const free = !!p.freeRein;
  // A free-rein scene sits on a card: rounded, with a soft shadow, and clipped to it.
  const card: React.CSSProperties = free && !whole
    ? { borderRadius: 18 * u, overflow: "hidden", boxShadow: `0 ${10 * u}px ${36 * u}px rgba(0,0,0,${onWhite(p.colour) && !overFootage ? 0.18 : 0.35})` }
    : {};
  // The whole graphic fades in and out with the Animation setting; the code does the rest.
  const { enter, exit } = moves(frame, fps, durationInFrames, p.animation);
  return (
    <div style={{ position: "relative", width: whole ? drawW : area.width, height: whole ? drawH : area.height, fontFamily: FONT_SANS, color: inkOf(p.colour), opacity: enter * (1 - exit) }}>
      <div style={{ position: "absolute", left: 0, top: whole ? 0 : titleH, width: drawW, height: drawH, ...card }}>
        {code ? (
          <CodeCanvas
            code={code}
            urls={(p.pictures ?? []).map((s) => `${p.assetBase}${s}`)}
            photoUrls={(p.photos ?? []).map((s) => `${p.assetBase}${s}`)}
            width={drawW}
            height={drawH}
            info={info}
            settings={p.codeSettings ?? {}}
            limit={free ? FREE_REIN_LIMIT_MS : FRAME_LIMIT_MS}
          />
        ) : (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44 * u, opacity: 0.7, ...(free ? { border: `${2 * u}px dashed currentColor` , borderRadius: 18 * u } : {}) }}>
            Paste the chatbot's code
          </div>
        )}
      </div>
      <TitleLines
        lines={lines}
        size={size}
        style={{ position: "absolute", ...(whole ? { left: drawW * FULL_AREA.x, width: area.width, top: drawH * FULL_AREA.y } : { left: 0, right: 0, top: 0 }), ...rise(ramp(frame, fps, area.start, 0.6), u) }}
      />
    </div>
  );
};

/** Straight over footage: the whole frame is the code's, with no card and nothing behind it. */
const Straight: React.FC<{ p: CustomProps }> = ({ p }) => {
  const { width, height, fps, durationInFrames } = useVideoConfig();
  useBeats(outBeat(durationInFrames, fps, p.animation));
  const area: Area = { width: width * FULL_AREA.w, height: height * FULL_AREA.h, start: areaStart("full", p.animation), layout: "full", u: width / 1920 };
  return (
    <AbsoluteFill>
      <CustomContent p={p} area={area} whole />
    </AbsoluteFill>
  );
};

export const Custom: React.FC<CustomProps> = (p) =>
  straightOver(p) ? (
    <Straight p={p} />
  ) : (
    <LayoutFrame {...p} layout="full" noFill={p.backdrop === "footage"}>
      {(area) => <CustomContent p={p} area={area} />}
    </LayoutFrame>
  );

/** Whether `colour` is White (for the prompt's wording). */
export const customOnWhite = (p: CustomProps) => onWhite(p.colour);
