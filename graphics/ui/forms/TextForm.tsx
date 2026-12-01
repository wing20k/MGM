import React, { useEffect, useState } from "react";
import { primaryFontFamily, useActiveBrand } from "../../src/brand";
import { defaultStackPace, framedSeconds, type FramedProps, isKineticStyle, type TextItem, type TextKind } from "../../src/mgm/framed";
import { defaultKineticPace, hasWordTimes, type KineticProps, type Mark, kineticSeconds, MAX_STATEMENTS } from "../../src/mgm/kinetic";
import { renumberItems, setMarks } from "../../src/mgm/beats";
import { closeTo, PALETTES } from "../../src/mgm/colours";
import { colourById, darkInk, fontSans } from "../../src/mgm/shared";
import { upload } from "../api";
import { MarkerTimes } from "../ResolveMarkers";
import { SaidWordsButton } from "../SaidWords";
import { ColourPicker } from "../ColourPicker";
import { FileButton, Group, LabelRow, PositionGrid, Sections, Segmented, Slider, Tip } from "../controls";
import { without } from "../pictureLists";
import { type FormProps, secs, Animation, EdgeControls, MarkControls, MoreWait } from "./common";

const TEXT_KINDS: [string, string][] = [["statement", "Statement"], ["keyTerm", "Key term"], ["question", "Question"], ["section", "Section title"]];
type Line = { i: number; text: string; wait?: number | null; at?: number | null };
// A style that suits each kind, when it's still on the first one.
const KIND_STYLE: Record<string, string> = { keyTerm: "side", question: "box", section: "split" };

// Checks whether the active sans font has a real Black/Heavy weight (900) distinct from Bold (700),
// cached per resolved font stack once document fonts are loaded.
const heavyWeightCache = new Map<string, boolean>();
let measureCtx: CanvasRenderingContext2D | null | undefined;
const hasHeavyWeight = (family: string): boolean => {
  if (typeof document === "undefined") return true;
  const loaded = !document.fonts || document.fonts.status === "loaded";
  if (loaded && heavyWeightCache.has(family)) return heavyWeightCache.get(family)!;
  if (measureCtx === undefined) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return true;
  const sample = "FOR JOB ROLES 0123";
  measureCtx.font = `900 100px ${family}`;
  const w900 = measureCtx.measureText(sample).width;
  measureCtx.font = `700 100px ${family}`;
  const w700 = measureCtx.measureText(sample).width;
  const hasBlack = Math.abs(w900 - w700) >= 0.5;
  if (loaded) heavyWeightCache.set(family, hasBlack);
  return hasBlack;
};

export const TextForm: React.FC<FormProps & { onPptx: (f: File) => void }> = ({ props, set, onPptx }) => {
  const activeBrand = useActiveBrand();
  const [, setFontsTick] = useState(0);
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts || document.fonts.status === "loaded") return;
    let alive = true;
    void document.fonts.ready.then(() => alive && setFontsTick((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [activeBrand, props.fontOverride]);
  const style: string = props.style ?? "corners";
  const stack = style === "stack";
  const kineticStyle = isKineticStyle(style);
  const activeSans = fontSans();
  const missingHeavy = stack && !hasHeavyWeight(activeSans);
  const kind: TextKind = kineticStyle ? "statement" : (props.kind ?? "statement");
  const statement = kind === "statement";
  const more: TextItem[] = props.more ?? [];
  const between = props.between ?? 1.7;
  // The lines, all of the graphic's kind, with their place (0 is `text`, n is more[n - 1]). A line with no kind
  // is from before every kind could have several: on another kind it was hidden, so it stays hidden.
  const lines: Line[] = [{ i: 0, text: props.text ?? "" }, ...more.map((m, k) => ({ ...m, i: k + 1, text: m.text ?? "" })).filter((m) => more[m.i - 1].kind || statement)].slice(0, MAX_STATEMENTS);
  const several = lines.length > 1;
  const stacked = several && props.arrange === "stacked";
  const update = (i: number, patch: Partial<TextItem>) => (i === 0 ? set(patch) : set({ more: more.map((m, k) => (k === i - 1 ? { ...m, ...patch } : m)) }));
  // A kind that isn't a statement can't have Kinetic's styles: the nearest is Corners.
  const offKinetic = (k: string) => (kineticStyle && k !== "statement" ? { style: "corners", pace: undefined } : {});
  // Lines from before, with no kind, are marked as lines, so they keep showing whatever the kind.
  const marked = () => more.map((m) => (m.kind ? m : { ...m, kind: kind }));
  const setKind = (v: TextKind) => {
    if (!several) {
      const fits = KIND_STYLE[v] && (style === "corners" || kineticStyle);
      return set({ kind: v, itemTimes: null, ...(fits ? { style: KIND_STYLE[v], pace: undefined } : offKinetic(v)) });
    }
    set({ kind: v, more: marked(), ...offKinetic(v) });
  };
  const addLine = () => set({ more: [...marked(), { text: "", kind }] });
  const remove = (i: number) => {
    const to = without(i);
    const itemTimes = renumberItems(renumberItems(renumberItems(renumberItems(props.itemTimes, "say", to), "mark", to), "kin", to), "stack", to);
    // Kinetic styles start the first statement at the marker (`start`), so the next one's own start goes there.
    // The other styles' marker is when the frame starts, which stays.
    const first = kineticStyle && typeof more[0]?.at === "number" ? setMarks(itemTimes, () => "start", [more[0].at], "start") : itemTimes;
    return i === 0 ? set({ text: more[0].text, more: more.slice(1), itemTimes: first }) : set({ more: more.filter((_, k) => k !== i - 1), itemTimes });
  };
  const second = !kineticStyle && statement && !!(props.tag?.trim() || props.bar?.trim());
  // Words timed to what's said have their own length, to a tenth of a second; the rest round up to whole seconds.
  const timedWords = style === "words" && hasWordTimes(props.itemTimes, 0);
  const rawNeeds = kineticStyle ? kineticSeconds(props as KineticProps) : framedSeconds(props as FramedProps);
  const needs = timedWords ? Math.ceil(rawNeeds * 10 - 0.5) / 10 : Math.ceil(rawNeeds);
  const brand = props.backdrop === "brand";
  // On the brand background in White, what's white elsewhere is black.
  const black = brand && props.colour === "white";
  const mark: Mark = props.mark ?? (stack ? "outline" : "bold");
  const markLabel = mark === "underline" ? "Underline" : mark === "bold" ? "Bold" : mark === "outline" ? "Hollow" : "Highlight";
  const starTip = `Put *stars* round a word or words to ${mark === "outline" ? "make them hollow letters" : mark === "bold" ? "make them bold" : `${mark} them`}.`;
  const importButton = (
    <span className="label-tools">
      {statement && <SaidWordsButton props={props} set={set} />}
      <FileButton small label="Import from .pptx…" accept=".pptx" onFile={onPptx} />
    </span>
  );
  const colourSummary = [
    props.textColour ? "Coloured text" : black ? "Black text" : "White text",
    null as string | null,
    `${markLabel.toLowerCase()} stars`,
    props.textEdge === "outline" ? "outline" : props.textEdge === "shadow" ? "soft shadow" : null,
  ];
  const shapeLabel = style === "corners" ? "Corner colour" : style === "block" ? "Block colour" : style === "box" || style === "side" || style === "split" || style === "underline" ? "Line colour" : null;
  if (shapeLabel) colourSummary[1] = `${props.cornerColour ? "coloured" : black ? "black" : "white"} ${shapeLabel.replace(" colour", "").toLowerCase().replace("corner", "corners")}`;
  const mainOf = (k: string) => (k === "keyTerm" ? "Term" : k === "question" ? "Question" : k === "section" ? "Title" : "Text");
  // Closing on a picture: Corners only.
  const corners = style === "corners";
  const closing = corners && !!props.closePicture;
  const [closeBusy, setCloseBusy] = useState(false);
  const [closeProblem, setCloseProblem] = useState("");
  const addClosePicture = async (f: File) => {
    setCloseBusy(true);
    setCloseProblem("");
    try {
      set({ closePicture: (await upload(f)).url });
    } catch (e) {
      setCloseProblem((e as Error).message);
    }
    setCloseBusy(false);
  };
  const hasDetail = (kind === "keyTerm" || kind === "question") && !several && !!(props.detail ?? "").trim();
  const nameOf = (n: number) => `${mainOf(kind)}${several ? ` ${n + 1}` : ""}`;

  return (
    <Sections
      content={
        <>
                    <label>Kind</label>
          <Segmented value={kind} options={TEXT_KINDS} onChange={(v) => setKind(v as TextKind)} />
          <label>Style</label>
          <select
            value={style}
            onChange={(e) => {
              const next = e.target.value;
              // Choosing Stack switches a default Bold mark to Hollow so starred words come out outlined.
              const markPatch = next === "stack" && (props.mark ?? "bold") === "bold" ? { mark: "outline" } : {};
              set({ style: next, pace: undefined, itemTimes: null, ...markPatch });
            }}
          >
            <optgroup label="With a shape">
              <option value="corners">Corners</option>
              <option value="box">Full box</option>
              <option value="side">Side rule</option>
              <option value="split">Split lines</option>
              <option value="underline">Underline rise</option>
              <option value="block">Block reveal</option>
            </optgroup>
            <optgroup label="Words only">
              <option value="plain">Plain</option>
              <option value="focus">Focus in</option>
              <option value="typewriter">Typewriter</option>
              <option value="stack">Stack</option>
            </optgroup>
            {statement && (
              <optgroup label="Word by word">
                <option value="words">Word by word</option>
                <option value="slam">Lines slam in</option>
                <option value="highlight">{markLabel} last</option>
              </optgroup>
            )}
          </select>
          {missingHeavy && (
            <p className="hint warn">
              The current font ({primaryFontFamily(activeSans) || "default"}) doesn't have an Extra Bold / Black weight (900), so Stack falls back to Bold. Pick a heavier font in Stage › Font or Settings › Brands for the chunky look.
            </p>
          )}
          {kineticStyle && (
            <>
              <label>Text</label>
              <Segmented value={props.align ?? "center"} options={[["center", "Centred"], ["left", "Left"]]} onChange={(v) => set({ align: v })} />
            </>
          )}
          {(kind === "question" || kind === "section") && (
            <>
              <label>Small line above <span className="muted">(optional{several ? ", over them all" : ""})</span></label>
              <input value={props.eyebrow ?? ""} placeholder={kind === "question" ? "Discussion question" : "Part 2"} onChange={(e) => set({ eyebrow: e.target.value })} />
            </>
          )}
          <LabelRow label={<>{several ? `${mainOf(kind)}s` : mainOf(kind)} <Tip text={`Each line stays a line${statement ? "" : ", and long ones wrap"}. ${starTip}`} /></>}>{importButton}</LabelRow>
          {lines.map((l, n) => (
            <React.Fragment key={l.i}>
              <div className="text-line">
                {several && <span className="muted line-num">{n + 1}</span>}
                <textarea
                  rows={kind === "question" && !several ? 3 : kineticStyle && !several ? 4 : 2}
                  value={l.text}
                  aria-label={nameOf(n)}
                  placeholder={kind === "keyTerm" ? "The term" : kind === "question" ? "What would you do differently?" : kind === "section" ? "The title" : kineticStyle ? "The words,\nline by line" : "The words"}
                  onChange={(e) => update(l.i, { text: e.target.value })}
                />
                {several && <button className="remove" title={`Remove ${nameOf(n).toLowerCase()}`} onClick={() => remove(l.i)}>×</button>}
              </div>
              {n > 0 && <MoreWait index={l.i - 1} wait={l.wait} at={l.at} between={between} after="the one before" onChange={(w) => update(l.i, { wait: w })} onClearAt={() => update(l.i, { at: null })} />}
            </React.Fragment>
          ))}
          {lines.length < MAX_STATEMENTS && (
            <div className="tool-row">
              <button onClick={addLine}>Add {statement ? "a line" : `another ${mainOf(kind).toLowerCase()}`}</button>
            </div>
          )}
          {several && (
            <>
              {!kineticStyle && (
                <>
                  <label>Show them</label>
                  <Segmented value={stacked ? "stacked" : "inTurn"} options={[["inTurn", "Replace each other"], ["stacked", "Build up"]]} onChange={(v) => set({ arrange: v === "stacked" ? "stacked" : undefined })} />
                </>
              )}
              <p className="hint">{kineticStyle || !stacked ? "Each replaces the one before, in the same frame; the last stays to the end." : "They build up, one under another, in the one frame: each comes in at its time and stays."}</p>
            </>
          )}
          {(kind === "keyTerm" || kind === "question") &&
            (several ? (
              <p className="hint">{kind === "keyTerm" ? "A definition" : "An answer"} shows with one {mainOf(kind).toLowerCase()} on its own.</p>
            ) : (
              <>
                <label>{kind === "keyTerm" ? "Definition" : "Answer"} <span className="muted">(optional)</span></label>
                <textarea rows={3} value={props.detail ?? ""} placeholder={kind === "keyTerm" ? "What it means, in a sentence" : "Comes in later, after time to think"} onChange={(e) => set({ detail: e.target.value })} />
              </>
            ))}
          {!kineticStyle && statement && (
            <>
              <label>Second line <span className="muted">(optional, stays put)</span></label>
              <input value={props.tag ?? ""} placeholder="Tag, in the colour" onChange={(e) => set({ tag: e.target.value })} />
              <input value={props.bar ?? ""} placeholder="Words on the white bar" onChange={(e) => set({ bar: e.target.value })} />
            </>
          )}
          {corners && (
            <>
              <LabelRow label={<>Close on a picture <span className="muted">(optional)</span> <Tip text="At the end the words go and the corners close in round a picture, such as a logo or a QR code, with a line of words under it if you like. Drop a picture anywhere in the window, or choose one." /></>}>
                <FileButton small label={closeBusy ? "Adding…" : props.closePicture ? "Change…" : "Choose…"} accept="image/*" onFile={addClosePicture} />
              </LabelRow>
              {props.closePicture && (
                <div className="tool-row">
                  <img className="close-thumb" src={props.closePicture} alt="" draggable={false} />
                  <button className="remove" title="No picture at the end" onClick={() => set({ closePicture: null })}>×</button>
                </div>
              )}
              {closeProblem && <p className="hint warn">{closeProblem}</p>}
              {closing && <input value={props.closeLine ?? ""} placeholder="Words under it (optional)" onChange={(e) => set({ closeLine: e.target.value })} />}
              {closing && (
                <>
                  <label title="A white card behind the picture. Keep it for a QR code: it needs a light border round it to scan.">Picture card</label>
                  <Segmented value={props.closeCard === false ? "none" : "white"} options={[["white", "White card"], ["none", "None"]]} onChange={(v) => set({ closeCard: v === "white" ? undefined : false })} />
                  <Slider label="Picture size" value={props.closeSize ?? 1} min={0.6} max={1.6} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ closeSize: v })} />
                </>
              )}
            </>
          )}
          <Group title="Colours and edge" summary={colourSummary.filter(Boolean).join(", ")}>
            <label>Text colour</label>
            <Segmented value={props.textColour ? "one" : "white"} options={[["white", black ? "Black" : "White"], ["one", "A colour"]]} onChange={(v) => set({ textColour: v === "one" ? PALETTES[0].colours[0] : null })} />
            {props.textColour && <ColourPicker value={props.textColour} onChange={(c) => set({ textColour: c })} />}
            {shapeLabel && (
              <>
                <label>{shapeLabel}</label>
                <Segmented value={props.cornerColour ? "one" : "white"} options={[["white", style === "block" ? (black ? "Black" : "The colour above") : black ? "Black" : "White"], ["one", "A colour"]]} onChange={(v) => set({ cornerColour: v === "one" ? PALETTES[0].colours[0] : null })} />
                {props.cornerColour && <ColourPicker value={props.cornerColour} onChange={(c) => set({ cornerColour: c })} />}
              </>
            )}
            <EdgeControls props={props} set={set} title="Round the words and any lines, so they show up over bright or busy footage. The tag and bar have their own boxes, so they don't need it." />
            <MarkControls props={props} set={set} dflt={stack ? "outline" : "bold"} bg={brand || kineticStyle ? colourById(props.colour).hex : undefined} black={black} />
            {second && (
              <>
                <label>Tag colour</label>
                <Segmented value={props.tagColour ? "one" : "main"} options={[["main", black ? "Black" : "The colour above"], ["one", "A colour"]]} onChange={(v) => set({ tagColour: v === "one" ? PALETTES[0].colours[0] : null })} />
                {props.tagColour && <ColourPicker value={props.tagColour} onChange={(c) => set({ tagColour: c })} />}
                <label>Bar colour</label>
                <Segmented value={props.barColour ? "one" : "white"} options={[["white", "White"], ["one", "A colour"]]} onChange={(v) => set({ barColour: v === "one" ? PALETTES[0].colours[0] : null })} />
                {props.barColour && <ColourPicker value={props.barColour} onChange={(c) => set({ barColour: c })} />}
              </>
            )}
          </Group>
          {brand && closeTo(props.textColour ?? (black ? darkInk() : "#FFFFFF"), colourById(props.colour).hex) && <p className="hint warn">This colour is close to the background, so it may not show. Check it in Resolve.</p>}
        </>
      }
      timing={
        <>
          {needs > (props.durationInSeconds ?? 8) && (
            <p className="hint warn">
              This takes about {needs}s; the graphic is {props.durationInSeconds}s.{" "}
              <button className="linkish" onClick={() => set({ durationInSeconds: needs })}>Make it {needs}s</button>
            </p>
          )}
          <MarkerTimes type="framed" props={props} set={set} />
          <Animation props={props} set={set} />
          {kineticStyle && !timedWords && (
            <Slider
              label={style === "words" ? "Time between words" : style === "slam" ? "Time between lines" : mark === "bold" ? "Time between bold words" : mark === "outline" ? "Time between hollow words" : `Time between ${mark}s`}
              value={props.pace ?? defaultKineticPace(style as KineticProps["style"])}
              min={style === "words" ? 0.05 : 0.2}
              max={style === "words" ? 0.8 : 2}
              step={0.01}
              fmt={secs}
              onChange={(v) => set({ pace: v })}
            />
          )}
          {style === "words" && (
            <>
              <label>On screen</label>
              <Segmented
                value={(props.wordsAtOnce ?? 0) > 0 ? "few" : "all"}
                options={[["all", "All the words"], ["few", "A few at a time"]]}
                // A line along the bottom of a shot needs an edge to read: a soft shadow, if it has none.
                onChange={(v) => set(v === "few" ? { wordsAtOnce: 5, ...(props.backdrop !== "brand" && !props.textEdge ? { textEdge: "shadow" } : {}) } : { wordsAtOnce: undefined })}
              />
              {(props.wordsAtOnce ?? 0) > 0 && (
                <>
                  <Slider label="About this many at a time" value={props.wordsAtOnce} min={2} max={10} step={1} fmt={(v) => `${v} words`} onChange={(v) => set({ wordsAtOnce: v })} />
                  <p className="hint">On one line along the bottom, as subtitles: each run comes in as it's said and the next replaces it, breaking early at a comma, full stop or pause. Starred words are {mark === "outline" ? "hollow" : "bold"}.</p>
                </>
              )}
              <label>Words to come</label>
              <Segmented value={props.said === "light" ? "light" : "appear"} options={[["appear", "Hidden till said"], ["light", "Dim, lit as said"]]} onChange={(v) => set({ said: v })} />
              {props.said === "light" && <p className="hint">The word being said is on a box in the graphic's colour (or the colour chosen for starred words).</p>}
              <label className="check">
                <input type="checkbox" checked={!!props.popStars} onChange={(e) => set({ popStars: e.target.checked || undefined })} /> Starred words pop as they come
              </label>
            </>
          )}
          {style === "typewriter" && <Slider label="Time per letter" value={props.pace ?? 0.045} min={0.01} max={0.2} step={0.005} fmt={(v) => `${v.toFixed(3)}s`} onChange={(v) => set({ pace: v })} />}
          {stack && (
            <>
              <label>Lines come in</label>
              <Segmented
                value={props.stackMove ?? "up"}
                options={[["up", "Rise up"], ["left", "Draw from left"], ["right", "Draw from right"]]}
                onChange={(v) => set({ stackMove: v === "up" ? undefined : v })}
              />
              <Slider
                label="Time between lines"
                value={props.pace ?? defaultStackPace(Math.max(1, (props.text ?? "").split("\n").filter((l: string) => l.trim()).length))}
                min={0}
                max={1.5}
                step={0.05}
                fmt={(v) => (v === 0 ? "All together" : secs(v))}
                onChange={(v) => set({ pace: v })}
              />
              <p className="hint">You can also drag individual lines on the timeline below the preview to sync them to speech.</p>
            </>
          )}
          {second && <Slider label="Second line after the words" value={props.barDelay ?? 0.9} min={0} max={5} step={0.1} fmt={secs} onChange={(v) => set({ barDelay: v })} />}
          {hasDetail && (
            <Slider label={kind === "keyTerm" ? "Definition after the term" : "Answer after the question"} value={props.detailDelay ?? (kind === "question" ? 3 : 0.4)} min={0} max={20} step={0.1} fmt={secs} onChange={(v) => set({ detailDelay: v })} />
          )}
          {lines.filter((x) => x.text.trim()).length > 1 && (
            <Slider label={stacked ? "The next comes in after" : "Each stays (once it's in)"} value={between} min={0.5} max={8} step={0.1} fmt={secs} onChange={(v) => set({ between: v })} />
          )}
        </>
      }
      stage={
        <>
          <label>Sits</label>
          <Segmented value={brand ? "brand" : "footage"} options={[["footage", "Over footage"], ["brand", "On the brand background"]]} onChange={(v) => set({ backdrop: v })} />
        </>
      }
      stageMore={
        !brand && !kineticStyle ? (
          <>
            <label>Position</label>
            <PositionGrid value={props.place ?? "center"} onChange={(v) => set({ place: v })} />
          </>
        ) : null
      }
      moreSummary={!brand && !kineticStyle ? "Position and place" : undefined}
    />
  );
};
