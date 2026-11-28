// A Custom graphic's settings: what the pasted code lets the editor change (its `settings`
// list, read when the preview starts the code). Sizes and numbers are sliders, words are
// boxes, colours are swatches, times are seconds, and places are dots to drag on a frame of
// the preview (Move things…). Changes are kept by name in `codeSettings`, so they carry
// over to a corrected paste that keeps the same names. Reset goes back to the code's own.
import React, { useEffect, useRef, useState } from "react";
import { CODE_EVENT, type CodeSetting, lastSettings, lateTimes, SETTINGS_EVENT } from "../src/mgm/custom";
import { colourById } from "../src/mgm/shared";
import { ColourPicker } from "./ColourPicker";
import { Slider } from "./controls";

type Changes = Record<string, unknown>;

/** The settings the preview found in `code` (none until it has started it). */
export const useCodeSettings = (code: string) => {
  const key = code.trim();
  const [list, setList] = useState<CodeSetting[] | null>(lastSettings?.code === key ? lastSettings.list : null);
  useEffect(() => {
    setList(lastSettings?.code === key ? lastSettings.list : null);
    const listen = (e: Event) => {
      const d = (e as CustomEvent<{ code: string; list: CodeSetting[] }>).detail;
      if (d.code === key) setList(d.list);
    };
    window.addEventListener(SETTINGS_EVENT, listen);
    return () => window.removeEventListener(SETTINGS_EVENT, listen);
  }, [key]);
  return list;
};

const round = (v: number, step: number) => Math.round(v / step) * step;
const stepFor = (v: number) => (Math.abs(v) <= 2 ? 0.01 : Math.abs(v) < 20 ? 0.1 : 1);
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** The controls for each setting, with Reset; places are moved in Move things. */
export const CodeSettingsForm: React.FC<{
  list: CodeSetting[];
  changes: Changes;
  duration: number;
  onChange: (next: Changes) => void;
  onMove: () => void;
}> = ({ list, changes, duration, onChange, onMove }) => {
  const [colourOpen, setColourOpen] = useState<string | null>(null);
  const valueOf = (s: CodeSetting) => (changes[s.key] ?? s.value) as CodeSetting["value"];
  const change = (key: string, v: unknown) => onChange({ ...changes, [key]: v });
  const reset = (key: string) => {
    const next = { ...changes };
    delete next[key];
    onChange(next);
  };
  const changedAny = list.some((s) => s.key in changes);
  const late = lateTimes(list, changes, duration);
  const secs = (v: number) => `${+v.toFixed(2)}s`;

  const row = (s: CodeSetting) => {
    const v = valueOf(s);
    const changed = s.key in changes;
    const resetBtn = changed && (
      <button className="linkish" title="Back to what the code had" onClick={() => reset(s.key)}>
        Reset
      </button>
    );
    if (s.kind === "size" || s.kind === "number") {
      const d = s.value as number;
      // A small size (a line width, say) has small steps; any size goes from a quarter to three times.
      const step = s.kind === "size" ? (d < 4 ? 0.05 : 1) : stepFor(d);
      const min = s.min ?? (s.kind === "size" ? round(d * 0.25, step) : Math.min(0, d));
      const max = s.max ?? (s.kind === "size" ? round(d < 4 ? d * 3 : Math.max(d * 3, d + 10), step) : d > 0 ? round(d * 3, step) || 1 : 1);
      return (
        <div key={s.key} className="code-setting">
          <Slider label={s.label} value={Number(v)} min={min} max={Math.max(max, min + step)} step={step} fmt={(x) => `${+x.toFixed(2)}`} onChange={(x) => change(s.key, x)} />
          {resetBtn}
        </div>
      );
    }
    if (s.kind === "seconds") {
      return (
        <div key={s.key} className="code-setting">
          <Slider label={s.label} value={Number(v)} min={s.min ?? 0} max={s.max ?? Math.max(duration, Number(s.value))} step={0.05} fmt={(x) => `${x.toFixed(2)}s`} onChange={(x) => change(s.key, x)} />
          {resetBtn}
        </div>
      );
    }
    if (s.kind === "words") {
      return (
        <div key={s.key} className="code-setting">
          <label>{s.label}</label>
          <input className="inline" value={String(v)} onChange={(e) => change(s.key, e.target.value)} />
          {resetBtn}
        </div>
      );
    }
    if (s.kind === "colour") {
      const hex = String(v);
      return (
        <div key={s.key} className="code-setting">
          <label>{s.label}</label>
          <button className="swatch-button" onClick={() => setColourOpen(colourOpen === s.key ? null : s.key)}>
            <span className="swatch" style={{ background: hex }} /> {hex}
          </button>
          {resetBtn}
          {colourOpen === s.key && <ColourPicker value={/^#[0-9a-f]{6}$/i.test(hex) ? hex.toUpperCase() : "#FFFFFF"} onChange={(h) => change(s.key, h)} />}
        </div>
      );
    }
    const [x, y] = v as [number, number];
    return (
      <div key={s.key} className="code-setting">
        <label>{s.label}</label>
        <span className="muted">
          {pct(x)} across, {pct(y)} down
        </span>
        {resetBtn}
      </div>
    );
  };

  // Grouped by kind, as a code's list can be long. Times and numbers are changed least, so
  // they start folded (open if one has been changed).
  return (
    <div className="code-settings">
      {late.length > 0 && (
        <p className="hint warn">
          {late.map((s) => `${s.label} (${secs(s.at)})`).join(", ").replace(/, ([^,]*)$/, " and $1")} {late.length === 1 ? "goes" : "go"} past the end of the graphic ({secs(duration)}), so part of it won't be
          seen. Check the length (it may be shorter than when the code was written), or change {late.length === 1 ? "it" : "them"} under Times and numbers.
        </p>
      )}
      {GROUPS.map(([title, kinds, folded]) => {
        const items = list.filter((s) => kinds.includes(s.kind));
        if (!items.length) return null;
        const head = (
          <>
            {title} <span className="muted">({items.length})</span>
          </>
        );
        const extra = kinds.includes("place") && (
          <div className="slot-buttons">
            <button onClick={onMove}>Move things…</button>
          </div>
        );
        return folded ? (
          <details key={title} className="code-group" open={items.some((s) => s.key in changes) || (late.length > 0 && kinds.includes("seconds")) || undefined}>
            <summary>{head}</summary>
            {items.map(row)}
          </details>
        ) : (
          <div key={title} className="code-group">
            <div className="code-group-head">{head}</div>
            {extra}
            {items.map(row)}
          </div>
        );
      })}
      {changedAny && (
        <div className="slot-buttons">
          <button onClick={() => onChange({})}>Reset all</button>
        </div>
      )}
    </div>
  );
};

const GROUPS: [string, CodeSetting["kind"][], boolean][] = [
  ["Places", ["place"], false],
  ["Words", ["words"], false],
  ["Sizes", ["size"], false],
  ["Colours", ["colour"], false],
  ["Times and numbers", ["seconds", "number"], true],
];

/** The main preview's drawing of the code, as a picture, or null. */
const grabDrawing = () => {
  const all = [...document.querySelectorAll<HTMLCanvasElement>("canvas[data-custom-code]")];
  const main = all.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
  if (!main) return null;
  try {
    return { url: main.toDataURL("image/png"), aspect: main.width / main.height };
  } catch {
    return null;
  }
};

/** The preview's frame with a dot for each place, to drag. */
export const MoveThings: React.FC<{
  list: CodeSetting[];
  changes: Changes;
  colour: string;
  overFootage: boolean;
  onChange: (next: Changes) => void;
  onClose: () => void;
}> = ({ list, changes, colour, overFootage, onChange, onClose }) => {
  const places = list.filter((s) => s.kind === "place");
  const [shot, setShot] = useState(grabDrawing);
  const stage = useRef<HTMLDivElement>(null);
  const latest = useRef(changes);
  latest.current = changes;
  const [dragging, setDragging] = useState<string | null>(null);

  // The picture follows the preview as it redraws.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const again = (e: Event) => {
      if ((e as CustomEvent).detail) return; // a problem: keep the last good picture
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setShot(grabDrawing()), 60);
    };
    window.addEventListener(CODE_EVENT, again);
    return () => {
      window.removeEventListener(CODE_EVENT, again);
      if (timer) clearTimeout(timer);
    };
  }, []);

  const placeOf = (s: CodeSetting) => (latest.current[s.key] ?? s.value) as [number, number];
  const at = (e: React.PointerEvent): [number, number] => {
    const r = stage.current!.getBoundingClientRect();
    const f = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
    return [f((e.clientX - r.left) / r.width), f((e.clientY - r.top) / r.height)];
  };

  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body wide" onClick={(e) => e.stopPropagation()}>
        <div className="editor-head">
          <h2>Move things</h2>
          <button onClick={onClose}>Done</button>
        </div>
        <p className="hint">Drag a dot to move what it's for. This is the preview at the playhead: move the playhead to see another moment.</p>
        <div
          ref={stage}
          className={`move-stage${overFootage ? " footage" : ""}`}
          style={{ aspectRatio: String(shot?.aspect ?? 16 / 9), background: overFootage ? undefined : colourById(colour).hex }}
        >
          {shot ? <img src={shot.url} alt="The preview's drawing" draggable={false} /> : <p className="hint">The preview hasn't drawn it yet.</p>}
          {places.map((s) => {
            const [x, y] = placeOf(s);
            return (
              <div
                key={s.key}
                className={`move-dot${dragging === s.key ? " on" : ""}${s.key in changes ? " moved" : ""}`}
                style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
                title={s.label}
                onPointerDown={(e) => {
                  e.preventDefault();
                  try {
                    (e.target as Element).setPointerCapture(e.pointerId);
                  } catch {
                    /* simulated pointers can't be captured */
                  }
                  setDragging(s.key);
                }}
                onPointerMove={(e) => dragging === s.key && onChange({ ...latest.current, [s.key]: at(e) })}
                onPointerUp={() => setDragging(null)}
              >
                <span>{s.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/** The follow-up for code that came without settings. */
export const ASK_FOR_SETTINGS = [
  "Thanks. Please send the same animation again, looking the same, with a settings list so I can adjust it in the app without asking you each time.",
  "",
  "Put this at the top of the code, outside draw, with an entry for everything worth adjusting: the words of each label, the text sizes, the place of each main part, the main colours, and when each part comes in. Use these forms (one of size, place, words, colour, seconds or number in each entry):",
  "",
  "```js",
  "const settings = {",
  '  labelSize: { label: "Label size", size: 32 },            // a size in 1080p pixels',
  '  sun:       { label: "Sun", place: [0.18, 0.25] },        // a place: fractions of width and height',
  '  sunWord:   { label: "Sun label", words: "Sun" },        // words',
  '  water:     { label: "Water colour", colour: "#007dc5" }, // a colour',
  '  rainAt:    { label: "Rain starts", seconds: 2.6 },       // a time in seconds',
  '  drops:     { label: "Raindrops", number: 4, min: 1, max: 12 },',
  "};",
  "```",
  "",
  "In draw, read each one as info.settings.name, never the numbers written in the code, so my changes take effect. It's the value itself, not the { label, … } entry: info.settings.sunWord is \"Sun\", info.settings.sun is [0.18, 0.25] (not info.settings.sunWord.words). Places are where the thing's centre goes. Keep the same names if you send corrected code later.",
  "",
  "Getting the settings right:",
  "- size is only for sizes in 1080p pixels. A multiplier, a scale or a fraction of the frame is a number with a sensible min and max.",
  "- Give a place only to a main part, and draw everything that belongs to it (its label, its rain, its arrows) from that place, so dragging the part moves them all. A label can have a small offset from its part, but not a place of its own.",
  "- Main lines and words stay info.colours.ink, not a colour setting.",
  "- Keep it to what an editor would really change: a dozen or so.",
  "",
  "Send the whole code again in one ```js block.",
].join("\n");
