// Lightweight MIT preview Player replacing @remotion/player.
// Scales a 1920x1080 logical stage to fit its container, drives frame-accurate rAF playback,
// and exposes the PlayerRef API used by Preview, Beats, and PlaceEditor.
import React, { Component, forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { FrameProvider } from "./index";

export type PlayerEventName = "frameupdate" | "seeked" | "play" | "pause" | "ended" | "error";
export type PlayerEventListener = (ev: { detail: any }) => void;

export type PlayerRef = {
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seekTo: (frame: number) => void;
  getCurrentFrame: () => number;
  isPlaying: () => boolean;
  getContainerNode: () => HTMLDivElement | null;
  addEventListener: (event: PlayerEventName, cb: PlayerEventListener) => void;
  removeEventListener: (event: PlayerEventName, cb: PlayerEventListener) => void;
};

export type PlayerProps<T extends Record<string, any> = Record<string, any>> = {
  component: React.ComponentType<T>;
  inputProps: T;
  durationInFrames: number;
  fps: number;
  compositionWidth?: number;
  compositionHeight?: number;
  style?: React.CSSProperties;
  controls?: boolean;
  clickToPlay?: boolean;
  loop?: boolean;
  autoPlay?: boolean;
  initiallyMuted?: boolean;
  acknowledgeRemotionLicense?: boolean;
  errorFallback?: (args: { error: Error }) => React.ReactNode;
};

class ErrorBoundary extends Component<
  { fallback?: (args: { error: Error }) => React.ReactNode; onError?: (err: Error) => void; children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    this.props.onError?.(error);
  }
  render() {
    if (this.state.error) {
      return this.props.fallback ? (
        this.props.fallback({ error: this.state.error })
      ) : (
        <div style={{ padding: 16, color: "#fff" }}>Preview error: {this.state.error.message}</div>
      );
    }
    return this.props.children;
  }
}

const fmtTime = (frame: number, fps: number) => {
  const s = Math.max(0, frame / Math.max(1, fps));
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${m}:${rem < 10 ? "0" : ""}${rem.toFixed(1)}`;
};

export const Player = forwardRef<PlayerRef, PlayerProps<any>>(function Player(
  {
    component: Comp,
    inputProps,
    durationInFrames,
    fps,
    compositionWidth = 1920,
    compositionHeight = 1080,
    style,
    controls = false,
    clickToPlay = true,
    loop = false,
    autoPlay = false,
    errorFallback,
  },
  ref,
) {
  const maxFrame = Math.max(0, Math.floor(durationInFrames) - 1);
  const [frame, setFrameState] = useState(0);
  const [playing, setPlaying] = useState(!!autoPlay);
  const [scale, setScale] = useState(0.5);

  const containerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  const exactFrameRef = useRef(0);
  const playingRef = useRef(!!autoPlay);
  const listeners = useRef<Record<PlayerEventName, Set<PlayerEventListener>>>({
    frameupdate: new Set(),
    seeked: new Set(),
    play: new Set(),
    pause: new Set(),
    ended: new Set(),
    error: new Set(),
  });

  const emit = useCallback((event: PlayerEventName, detail: any = {}) => {
    listeners.current[event].forEach((cb) => {
      try {
        cb({ detail });
      } catch {}
    });
  }, []);

  const setFrame = useCallback(
    (next: number, isSeek = false) => {
      const clamped = Math.max(0, Math.min(maxFrame, Math.round(next)));
      frameRef.current = clamped;
      if (isSeek) exactFrameRef.current = clamped;
      setFrameState(clamped);
      emit("frameupdate", { frame: clamped });
      if (isSeek) emit("seeked", { frame: clamped });
    },
    [maxFrame, emit],
  );

  // Clamp frame if duration shrinks
  useEffect(() => {
    if (frameRef.current > maxFrame) {
      exactFrameRef.current = maxFrame;
      setFrame(maxFrame);
    }
  }, [maxFrame, setFrame]);

  // Measure container width to scale the logical 1920x1080 canvas crisply
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(w / compositionWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [compositionWidth]);

  // Frame-accurate requestAnimationFrame playback loop
  useEffect(() => {
    playingRef.current = playing;
    if (!playing) return;
    let raf = 0;
    let lastTime = performance.now();
    exactFrameRef.current = frameRef.current;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      exactFrameRef.current += dt * fps;
      if (exactFrameRef.current >= durationInFrames) {
        if (loop) {
          exactFrameRef.current = exactFrameRef.current % Math.max(1, durationInFrames);
        } else {
          exactFrameRef.current = maxFrame;
          setFrame(maxFrame);
          setPlaying(false);
          emit("pause");
          emit("ended");
          return;
        }
      }
      const next = Math.min(maxFrame, Math.floor(exactFrameRef.current));
      if (next !== frameRef.current) setFrame(next);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, fps, durationInFrames, maxFrame, loop, setFrame, emit]);

  const play = useCallback(() => {
    if (frameRef.current >= maxFrame && !loop) setFrame(0, true);
    setPlaying(true);
    emit("play");
  }, [maxFrame, loop, setFrame, emit]);

  const pause = useCallback(() => {
    setPlaying(false);
    emit("pause");
  }, [emit]);

  const toggle = useCallback(() => {
    if (playingRef.current) pause();
    else play();
  }, [play, pause]);

  useImperativeHandle(
    ref,
    () => ({
      play,
      pause,
      toggle,
      seekTo: (f: number) => setFrame(f, true),
      getCurrentFrame: () => frameRef.current,
      isPlaying: () => playingRef.current,
      getContainerNode: () => containerRef.current,
      addEventListener: (event, cb) => listeners.current[event]?.add(cb),
      removeEventListener: (event, cb) => listeners.current[event]?.delete(cb),
    }),
    [play, pause, toggle, setFrame],
  );

  return (
    <div
      ref={containerRef}
      className="mgm-player"
      onClick={(e) => {
        if (!clickToPlay) return;
        if ((e.target as HTMLElement | null)?.closest(".mgm-player-controls")) return;
        toggle();
      }}
      style={{ position: "relative", overflow: "hidden", userSelect: "none", cursor: clickToPlay ? "pointer" : undefined, ...style }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: compositionWidth,
          height: compositionHeight,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          pointerEvents: "none",
        }}
      >
        <ErrorBoundary fallback={errorFallback} onError={(error) => emit("error", { error })}>
          <FrameProvider
            value={{
              frame,
              fps,
              durationInFrames,
              width: compositionWidth,
              height: compositionHeight,
              rendering: false,
            }}
          >
            <Comp {...inputProps} />
          </FrameProvider>
        </ErrorBoundary>
      </div>
      {controls && (
        <div
          className="mgm-player-controls"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 2,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 10px",
            background: "linear-gradient(to top, rgba(0,0,0,0.72), rgba(0,0,0,0))",
          }}
        >
          <button
            type="button"
            aria-label={playing ? "Pause" : "Play"}
            onClick={toggle}
            style={{
              background: "rgba(255,255,255,0.16)",
              border: "1px solid rgba(255,255,255,0.25)",
              color: "#fff",
              borderRadius: 4,
              padding: "2px 8px",
              fontSize: 12,
              lineHeight: 1.4,
              boxShadow: "none",
            }}
          >
            {playing ? "❚❚" : "▶"}
          </button>
          <input
            type="range"
            aria-label="Seek frame"
            min={0}
            max={maxFrame}
            step={1}
            value={frame}
            onChange={(e) => setFrame(Number(e.target.value), true)}
            style={{ flex: 1, margin: 0, cursor: "pointer" }}
          />
          <span style={{ color: "rgba(255,255,255,0.88)", fontSize: 11, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
            {fmtTime(frame, fps)} / {fmtTime(maxFrame, fps)}
          </span>
        </div>
      )}
    </div>
  );
});
