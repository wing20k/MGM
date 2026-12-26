// The live preview: the graphic in @remotion/player over a chosen backdrop.

import React, { useEffect, useRef, useState } from "react";
import { Player, type PlayerRef } from "../src/engine/Player";
import { BeatsContext } from "../src/mgm/beats";
import { examplesOf, GRAPHICS, type GraphicType, hasContent, NO_PICTURE, PAGE_RULES } from "../src/mgm/registry";
import { BeatTimeline, editBeat, previewBeats, useBeatCollector } from "./Beats";
import { Segmented } from "./controls";
import { api, type Props, storage, upload, useFeatures } from "./api";
import { PlaceEditor, placing, usePlacing } from "./PlaceEditor";
import { ExtrasEditor } from "./Extras";
import { placeable } from "../src/mgm/placed";
import { clipPlan } from "../src/mgm/clipPlan.mjs";
import { quickWords } from "../src/mgm/tooQuick";
import { useTooQuick } from "./tooQuickCheck";

// Remembered per Mac, like the Suggestions button.
const SAFE_KEY = "mgm-safe-areas";

export const Preview: React.FC<{ cleared: number; type: GraphicType; props: Props; frames: number; onPatch: (patch: Props) => void; large: boolean; onLarge: () => void; extrasOn?: boolean }> = ({ cleared, type, props, frames, onPatch, large, onLarge, extrasOn }) => {
  const { resolveEnabled } = useFeatures();
  // The markers' notes go under the preview, so it can make room for them.
  const [notes, setNotes] = useState<HTMLDivElement | null>(null);
  const [backdrop, setBackdrop] = useState<"checker" | "black" | "frame">("checker");
  const [backdropUrl, setBackdropUrl] = useState("");
  // The frame from Resolve's playhead: being fetched, or why it couldn't be.
  const [fromResolve, setFromResolve] = useState<"" | "busy" | { error: string }>("");
  const showFrame = (url: string) => {
    setBackdropUrl(url);
    setBackdrop("frame");
    // On a callout, this is the still it's drawn on too.
    if (type === "callout") onPatch({ frameStill: url });
  };
  const grabFromResolve = async () => {
    setFromResolve("busy");
    try {
      const r = await api<{ url: string }>("/api/resolve/frame", {});
      showFrame(r.url);
      setFromResolve("");
    } catch (e) {
      setFromResolve({ error: (e as Error).message });
    }
  };
  const [safe, setSafe] = useState(() => storage.get(SAFE_KEY) === "1");
  const player = useRef<PlayerRef>(null);
  // Keys, as in Resolve: Space plays or pauses, ← and → step a frame (with Shift, a second). Not while typing, nor
  // with a dialog open; Space on a focused button presses that button, as it always does (the player's own Play too).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const p = player.current;
      if (!p || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])") || document.querySelector(".modal")) return;
      if (e.key === " ") {
        if (t?.closest("button, a, [role=button], summary, label")) return;
        e.preventDefault();
        p.toggle();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        p.pause();
        const step = (e.shiftKey ? props.fps : 1) * (e.key === "ArrowLeft" ? -1 : 1);
        p.seekTo(Math.max(0, Math.min(frames - 1, p.getCurrentFrame() + step)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [frames, props.fps]);
  // Move and size, from the Stage card's drawer: only while this graphic can be moved, and off on another graphic.
  const placingOn = usePlacing();
  const canPlace = placeable(type, props);
  useEffect(() => {
    if (placing.get()) placing.set(false);
  }, [type]);
  useEffect(() => {
    if (!canPlace && placing.get()) placing.set(false);
  }, [canPlace]);
  // A callout's still is the backdrop to see it on, too.
  const still: string = type === "callout" ? (props.frameStill ?? "") : "";
  useEffect(() => {
    if (!still) return;
    setBackdropUrl(still);
    setBackdrop("frame");
  }, [still]);
  // Clear takes the still away; the backdrop goes with it, so the two always agree.
  const lastStill = useRef({ type, still });
  useEffect(() => {
    if (lastStill.current.type === "callout" && type === "callout" && lastStill.current.still && !still) {
      setBackdropUrl("");
      setBackdrop("checker");
    }
    lastStill.current = { type, still };
  }, [type, still]);
  // Clear all, for another video: the still goes, whichever graphic is showing.
  useEffect(() => {
    if (!cleared) return;
    setBackdropUrl("");
    setBackdrop((b) => (b === "frame" ? "checker" : b));
  }, [cleared]);
  // A frame chosen on another tab is the callout's still as well, if it hasn't one.
  useEffect(() => {
    if (type === "callout" && !still && backdrop === "frame" && backdropUrl) onPatch({ frameStill: backdropUrl });
    // Only on coming to this tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);
  const { report, beats } = useBeatCollector();
  previewBeats.main = beats;
  // A player that hits an error stays on its error screen until it's remounted, so
  // it gets a fresh one when another table, quote, timeline or statement is added
  // or removed (the graphic's parts change), and after an error once anything changes.
  const [retry, setRetry] = useState(0);
  const failed = useRef<Props | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const quick = useTooQuick(type, props);
  const mountKey = `${type}-${props.fps}-${(props.more ?? []).length}-${retry}`;
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const onError = () => (failed.current = latest.current);
    p.addEventListener("error", onError);
    return () => p.removeEventListener("error", onError);
  }, [mountKey]);
  useEffect(() => {
    if (failed.current && failed.current !== props) {
      failed.current = null;
      setRetry((r) => r + 1);
    }
  }, [props]);
  return (
    <>
      <div className="preview-bar">
        <span className="muted">Preview backdrop</span>
        <Segmented
          value={backdrop}
          options={[
            ["checker", "Checkerboard"],
            ["black", "Black"],
            ["frame", "Video frame"],
          ]}
          onChange={(v) => setBackdrop(v as typeof backdrop)}
        />
        {backdrop === "frame" && resolveEnabled && (
          <button
            title="The frame under Resolve's playhead, without the app's own graphics on it: put the playhead on the shot this graphic goes over"
            disabled={fromResolve === "busy"}
            onClick={grabFromResolve}
          >
            {fromResolve === "busy" ? "Getting the frame…" : "From Resolve"}
          </button>
        )}
        {backdrop === "frame" && resolveEnabled && typeof fromResolve === "object" && <span className="hint warn">{fromResolve.error}</span>}
        {backdrop === "frame" && (
          <label className="filebtn">
            {backdropUrl ? "Change frame…" : "Choose a still…"}
            <input type="file" accept="image/*" hidden onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const { url } = await upload(f);
              showFrame(url);
            }} />
          </label>
        )}
        <label className="check" title="Action safe (93%) and title safe (90%), as in EBU R 95. Shown in the preview only, never exported.">
          <input type="checkbox" checked={safe} onChange={(e) => {
            setSafe(e.target.checked);
            storage.set(SAFE_KEY, e.target.checked ? "1" : null);
          }} /> Safe areas
        </label>
        <button className={`large-button${large ? " on" : ""}`} title={large ? "Bring the form back" : "Hide the form, to make the preview larger"} onClick={onLarge}>
          {large ? "Show the form" : "Large preview"}
        </button>
      </div>
      <div className="preview-fit">
      <div
        className={`stage ${backdrop}`}
        style={backdrop === "frame" && backdropUrl ? { backgroundImage: `url(${backdropUrl})` } : undefined}
      >
        <BeatsContext.Provider value={report}>
        <Player
          key={mountKey}
          ref={player}
          component={GRAPHICS[type].component}
          inputProps={props}
          durationInFrames={frames}
          fps={props.fps}
          compositionWidth={1920}
          compositionHeight={1080}
          style={{ width: "100%", aspectRatio: "16 / 9" }}
          controls
          loop
          autoPlay
          // Its own sound (a clip card's) is played beside it; muted, the browser lets it start by itself (and says nothing).
          initiallyMuted
          acknowledgeRemotionLicense
          errorFallback={({ error }) => (
            <div className="preview-error">
              <strong>The preview hit a problem</strong>
              <span>{error.message}</span>
              <span className="muted">It tries again when you change something.</span>
            </div>
          )}
        />
        </BeatsContext.Provider>
        {type === "clip" && props.sound && <ClipSoundPlayer key={mountKey} player={player} props={props} />}
        {!hasContent(type, props) && <EmptyHint type={type} />}
        {extrasOn && <ExtrasEditor type={type} props={props} onPatch={onPatch} />}
        {placingOn && canPlace && !extrasOn && <PlaceEditor props={props} player={player} frames={frames} onPatch={onPatch} />}
        {safe && (
          <div className="safe-areas" aria-hidden>
            <div className="safe action"><span>Action safe</span></div>
            <div className="safe title"><span>Title safe</span></div>
          </div>
        )}
      </div>
      </div>
      <BeatTimeline
        id="main"
        beats={beats}
        player={player}
        frames={frames}
        fps={props.fps}
        mountKey={mountKey}
        notesIn={notes}
        canEdit={(beat, part) => editBeat(props, beat, part, 0, beats, frames / props.fps) !== null}
        edit={(beat, part) => {
          // Each move is worked out from the graphic as it was when the drag began.
          const base = props;
          const all = beats;
          const total = frames / props.fps;
          return editBeat(base, beat, part, 0, all, total) ? (dt) => onPatch(editBeat(base, beat, part, dt, all, total)!) : null;
        }}
      />
      <div className="beats-notes" ref={setNotes} />
      {quick && <p className="beats-warn quick" role="status">{quickWords(quick)}</p>}
    </>
  );
};

/** A clip card's sound along with its preview, once it's turned on: a browser won't start sound by itself. */
const ClipSoundPlayer: React.FC<{ player: React.RefObject<PlayerRef | null>; props: Props }> = ({ player, props }) => {
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const plan = clipPlan(props);
  useEffect(() => {
    const p = player.current;
    const a = audio.current;
    if (!p || !a) return;
    const follow = () => {
      const t = p.getCurrentFrame() / props.fps - plan.at;
      const playing = on && p.isPlaying() && t >= 0 && t < plan.long;
      if (!playing) return a.pause();
      if (Math.abs(a.currentTime - (plan.from + t)) > 0.15) a.currentTime = plan.from + t;
      if (a.paused) void a.play().catch(() => {});
    };
    const stop = () => a.pause();
    p.addEventListener("frameupdate", follow);
    p.addEventListener("pause", stop);
    return () => {
      p.removeEventListener("frameupdate", follow);
      p.removeEventListener("pause", stop);
      a.pause();
    };
  }, [on, props.fps, plan.at, plan.from, plan.long, props.sound.url]);
  return (
    <>
      <audio ref={audio} src={props.sound.url} preload="auto" />
      <button className={`clip-sound${on ? " on" : ""}`} onClick={() => setOn(!on)}>{on ? "Sound on" : "Hear the clip"}</button>
    </>
  );
};

/**
 * What to do with an empty graphic, on the preview itself (the page only, never exported): the same on every graphic,
 * from its page rules, so no preview is a blank frame with nothing to go on.
 */
const EmptyHint: React.FC<{ type: GraphicType }> = ({ type }) => {
  const rules = PAGE_RULES[type];
  // Graphics that are their pictures (not the side panel, whose pictures are extra) ask for them first.
  const noun = rules.pictures && rules.empty === NO_PICTURE ? (rules.pictures.list === "slides" ? "slides" : "images") : null;
  const drop = /^nothing to drop/i.test(rules.drop) ? null : rules.drop;
  return (
    <div className="empty-hint" aria-live="polite">
      <strong>{noun ? `Add ${noun} on the Content tab to see it here` : "Fill in the Content tab to see it here"}</strong>
      {drop && <span>{drop}, anywhere in the window</span>}
      {examplesOf(type).length > 0 && <span>Or Show example, at the top right, to see one</span>}
    </div>
  );
};
