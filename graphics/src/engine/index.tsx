// Lightweight MIT frame-driven animation engine (drop-in replacement for the small subset of Remotion
// primitives used by Motion Graphics Maker: frame context, interpolate, cubic-bezier Easing, AbsoluteFill,
// Img, and delayRender gates).
import React, { createContext, useContext, useEffect, useRef } from "react";

export type VideoConfig = {
  id: string;
  fps: number;
  durationInFrames: number;
  width: number;
  height: number;
  defaultProps: Record<string, unknown>;
};

export type FrameState = VideoConfig & {
  frame: number;
  rendering: boolean;
};

const DEFAULT_STATE: FrameState = {
  id: "mgm",
  frame: 0,
  fps: 30,
  durationInFrames: 300,
  width: 1920,
  height: 1080,
  rendering: false,
  defaultProps: {},
};

export const FrameContext = createContext<FrameState>(DEFAULT_STATE);

let renderingFlag = false;
export const setRenderingMode = (on: boolean) => {
  renderingFlag = on;
};

export const FrameProvider: React.FC<{ value: Partial<FrameState> & { frame: number }; children: React.ReactNode }> = ({
  value,
  children,
}) => (
  <FrameContext.Provider value={{ ...DEFAULT_STATE, rendering: renderingFlag, ...value }}>
    {children}
  </FrameContext.Provider>
);

export const useCurrentFrame = () => useContext(FrameContext).frame;
export const useVideoConfig = (): VideoConfig => {
  const { id, fps, durationInFrames, width, height, defaultProps } = useContext(FrameContext);
  return { id, fps, durationInFrames, width, height, defaultProps };
};

export const getRemotionEnvironment = () => ({
  isRendering: renderingFlag,
  isStudio: false,
  isPlayer: !renderingFlag,
});
export const isRendering = () => renderingFlag;

/* ---------------- Render gates (delayRender / continueRender / cancelRender) ---------------- */

let nextHandle = 1;
const pending = new Map<number, { label?: string; created: number }>();
let gatesOpenedSinceReset = false;
let cancelledError: Error | null = null;
const gateListeners = new Set<() => void>();
const notifyGates = () => gateListeners.forEach((fn) => fn());

export const resetRenderGates = () => {
  pending.clear();
  gatesOpenedSinceReset = false;
  cancelledError = null;
};

export const delayRender = (label?: string, _opts?: { timeoutInMilliseconds?: number }): number => {
  const id = nextHandle++;
  gatesOpenedSinceReset = true;
  pending.set(id, { label, created: Date.now() });
  notifyGates();
  return id;
};

export const continueRender = (handle: number) => {
  if (pending.delete(handle)) notifyGates();
};

export const cancelRender = (err: unknown) => {
  cancelledError = err instanceof Error ? err : new Error(String(err));
  pending.clear();
  notifyGates();
};

/** Whether what's been drawn still waits for a picture or a font. */
export const renderWaits = () => pending.size > 0 || !!cancelledError || document.fonts?.status === "loading";

/** Waits for React effects, fonts, and all pending delayRender handles to settle before capturing a frame. */
export const waitForRenderGates = (timeoutMs = 20000, fast = false): Promise<void> =>
  new Promise((resolve, reject) => {
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let raf1 = 0;
    let raf2 = 0;
    let done = false;

    let tick1: ReturnType<typeof setTimeout> | null = null;
    let tick2: ReturnType<typeof setTimeout> | null = null;

    const clearTicks = () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (tick1) clearTimeout(tick1);
      if (tick2) clearTimeout(tick2);
      tick1 = null;
      tick2 = null;
    };

    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      clearTicks();
      gateListeners.delete(check);
      if (err) reject(err);
      else resolve();
    };

    const nextPaint = (cb: () => void, slot: 1 | 2) => {
      let ran = false;
      const run = () => {
        if (ran || done) return;
        ran = true;
        cb();
      };
      const r = requestAnimationFrame(run);
      const t = setTimeout(run, fast ? 18 : 34);
      if (slot === 1) {
        raf1 = r;
        tick1 = t;
      } else {
        raf2 = r;
        tick2 = t;
      }
    };

    const check = () => {
      if (done) return;
      if (cancelledError) return finish(cancelledError);
      if (pending.size > 0) return;
      // Fast path for subsequent pure DOM frames with no delayRender gates and fonts already loaded:
      // one paint tick is enough before CDP Page.captureScreenshot syncs with the compositor.
      const singleTick = fast && !gatesOpenedSinceReset && (typeof document === "undefined" || !document.fonts || document.fonts.status === "loaded");
      clearTicks();
      nextPaint(() => {
        if (done) return;
        if (cancelledError) return finish(cancelledError);
        if (pending.size > 0) return;
        if (singleTick && !gatesOpenedSinceReset) return finish();
        nextPaint(() => {
          if (done) return;
          if (cancelledError) return finish(cancelledError);
          if (pending.size > 0) return;
          finish();
        }, 2);
      }, 1);
    };

    timer = setTimeout(() => {
      const labels = [...pending.values()].map((v) => v.label || "unnamed").join(", ");
      finish(new Error(`Timed out after ${Date.now() - start}ms waiting for: ${labels || "frame"}`));
    }, timeoutMs);

    gateListeners.add(check);
    if (typeof document !== "undefined" && document.fonts && document.fonts.status !== "loaded") {
      document.fonts.ready.then(check, check);
    } else {
      check();
    }
  });

/* ---------------- Easing (exact cubic-bezier solver) ---------------- */

const bezierCurve = (mX1: number, mY1: number, mX2: number, mY2: number) => {
  if (mX1 === mY1 && mX2 === mY2) return (x: number) => x;
  const A = (a1: number, a2: number) => 1 - 3 * a2 + 3 * a1;
  const B = (a1: number, a2: number) => 3 * a2 - 6 * a1;
  const C = (a1: number) => 3 * a1;
  const calc = (t: number, a1: number, a2: number) => ((A(a1, a2) * t + B(a1, a2)) * t + C(a1)) * t;
  const slope = (t: number, a1: number, a2: number) => 3 * A(a1, a2) * t * t + 2 * B(a1, a2) * t + C(a1);

  const solveT = (x: number) => {
    let guess = x;
    for (let i = 0; i < 6; i++) {
      const s = slope(guess, mX1, mX2);
      if (Math.abs(s) < 1e-6) break;
      const err = calc(guess, mX1, mX2) - x;
      guess -= err / s;
    }
    if (guess >= 0 && guess <= 1 && Math.abs(calc(guess, mX1, mX2) - x) < 1e-5) return guess;
    // Binary subdivision fallback for steep curves
    let lo = 0;
    let hi = 1;
    guess = x;
    for (let i = 0; i < 16; i++) {
      const v = calc(guess, mX1, mX2);
      if (Math.abs(v - x) < 1e-6) return guess;
      if (x > v) lo = guess;
      else hi = guess;
      guess = (lo + hi) * 0.5;
    }
    return guess;
  };

  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return calc(solveT(x), mY1, mY2);
  };
};

export const Easing = {
  linear: (t: number) => t,
  quad: (t: number) => t * t,
  cubic: (t: number) => t * t * t,
  ease: bezierCurve(0.42, 0, 1, 1),
  bezier: bezierCurve,
  in: (easing: (t: number) => number) => easing,
  out: (easing: (t: number) => number) => (t: number) => 1 - easing(1 - t),
  inOut: (easing: (t: number) => number) => (t: number) =>
    t < 0.5 ? easing(t * 2) / 2 : 1 - easing((1 - t) * 2) / 2,
};

/* ---------------- interpolate ---------------- */

export type ExtrapolateType = "extend" | "clamp" | "identity";

export type InterpolateOptions = {
  extrapolateLeft?: ExtrapolateType;
  extrapolateRight?: ExtrapolateType;
  easing?: (t: number) => number;
};

export const interpolate = (
  input: number,
  inputRange: readonly number[],
  outputRange: readonly number[],
  options?: InterpolateOptions,
): number => {
  if (inputRange.length < 2 || inputRange.length !== outputRange.length) {
    throw new Error("interpolate: inputRange and outputRange must have the same length (>= 2)");
  }
  const left = options?.extrapolateLeft ?? "extend";
  const right = options?.extrapolateRight ?? "extend";
  const easing = options?.easing ?? Easing.linear;

  let i = 0;
  while (i < inputRange.length - 2 && input > inputRange[i + 1]) i++;

  const inMin = inputRange[i];
  const inMax = inputRange[i + 1];
  const outMin = outputRange[i];
  const outMax = outputRange[i + 1];

  if (input < inMin) {
    if (left === "identity") return input;
    if (left === "clamp") return outMin;
  }
  if (input > inMax) {
    if (right === "identity") return input;
    if (right === "clamp") return outMax;
  }

  if (inMax === inMin) return input <= inMin ? outMin : outMax;
  let t = (input - inMin) / (inMax - inMin);
  if (t >= 0 && t <= 1) t = easing(t);
  return outMin + t * (outMax - outMin);
};

/* ---------------- Layout & Media Components ---------------- */

export const AbsoluteFill: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ style, ...rest }) => (
  <div
    {...rest}
    style={{
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: "100%",
      height: "100%",
      display: "flex",
      flexDirection: "column",
      ...style,
    }}
  />
);

export const Img: React.FC<React.ImgHTMLAttributes<HTMLImageElement>> = ({ src, onLoad, onError, ...rest }) => {
  const ref = useRef<HTMLImageElement>(null);
  const handleRef = useRef<number | null>(null);

  const release = () => {
    if (handleRef.current !== null) {
      continueRender(handleRef.current);
      handleRef.current = null;
    }
  };

  useEffect(() => {
    if (!renderingFlag || !src) return;
    const el = ref.current;
    if (el?.complete && el.naturalWidth > 0) return;
    handleRef.current = delayRender(`Loading image ${src.slice(0, 60)}`);
    if (el?.complete) release();
    return release;
  }, [src]);

  return (
    <img
      ref={ref}
      src={src}
      {...rest}
      onLoad={(e) => {
        release();
        onLoad?.(e);
      }}
      onError={(e) => {
        release();
        onError?.(e);
      }}
    />
  );
};
