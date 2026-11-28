// Picking a chart colour: preset swatches, colours used lately on this Mac, the
// Mac's own colour picker (wheel, RGB sliders, eyedropper) and a hex box.
import React, { useEffect, useRef, useState } from "react";
import { normaliseHex, PALETTES } from "../src/mgm/colours";

// Recent colours, shared by every picker on the page and kept in settings.json.
let recent: string[] = [];
const listeners = new Set<(r: string[]) => void>();
let loaded = false;
const setRecent = (r: string[]) => {
  recent = r;
  listeners.forEach((l) => l(r));
};
const remember = (hex: string) => {
  if (PALETTES.some((p) => p.colours.includes(hex))) return; // presets are always there
  fetch("/api/colours", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ colour: hex }) })
    .then((r) => r.json())
    .then((j) => j.recent && setRecent(j.recent))
    .catch(() => {});
};
const useRecent = () => {
  const [r, set] = useState(recent);
  useEffect(() => {
    listeners.add(set);
    if (!loaded) {
      loaded = true;
      fetch("/api/colours")
        .then((x) => x.json())
        .then((j) => setRecent(j.recent ?? []))
        .catch(() => {});
    }
    return () => void listeners.delete(set);
  }, []);
  return r;
};

const Swatches: React.FC<{ name: string; colours: string[]; value: string; onPick: (c: string) => void }> = ({ name, colours, value, onPick }) => (
  <div className="swatch-row">
    <span className="swatch-name">{name}</span>
    {colours.map((c) => (
      <button key={c} className={`swatch${c === value ? " on" : ""}`} style={{ background: c }} title={c} onClick={() => onPick(c)} />
    ))}
  </div>
);

export const ColourPicker: React.FC<{ value: string; onChange: (hex: string) => void }> = ({ value, onChange }) => {
  const recentColours = useRecent();
  const [hex, setHex] = useState(value);
  useEffect(() => setHex(value), [value]);
  // The Mac picker sends a stream of colours while it's open; remember only the
  // one it settles on ("change", not React's onChange, which is "input").
  const native = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = native.current;
    if (!el) return;
    const done = () => remember(el.value.toUpperCase());
    el.addEventListener("change", done);
    return () => el.removeEventListener("change", done);
  }, []);
  const typed = normaliseHex(hex);
  return (
    <div className="colour-picker">
      {PALETTES.map((p) => (
        <Swatches key={p.id} name={p.name} colours={p.colours} value={value} onPick={onChange} />
      ))}
      {recentColours.length > 0 && <Swatches name="Recent" colours={recentColours} value={value} onPick={onChange} />}
      <div className="colour-custom">
        <label className="filebtn colour-more" title="The Mac's colour picker: wheel, sliders and an eyedropper">
          <span className="swatch" style={{ background: value }} />
          More…
          <input ref={native} type="color" value={value.toLowerCase()} onChange={(e) => onChange(e.target.value.toUpperCase())} />
        </label>
        <input
          className={`colour-hex${typed ? "" : " bad"}`}
          value={hex}
          spellCheck={false}
          placeholder="#3BA3D8"
          onChange={(e) => {
            setHex(e.target.value);
            const h = normaliseHex(e.target.value);
            if (h) onChange(h);
          }}
          onBlur={() => {
            if (typed) {
              setHex(typed);
              remember(typed);
            } else setHex(value);
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
      </div>
    </div>
  );
};
