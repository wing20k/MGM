import React, { useState } from "react";
import { PieceCaptions } from "./CaptionField";
import {
  canGoByLine,
  LINE_GAP,
  lineKey,
  MOVE_IDS,
  MOVES,
  type MoveId,
  type MoveKind,
  type Piece,
  type RebuiltProps,
  refitTo,
  SIDES,
  type Side,
  type Step,
  stepAt,
  stepKey,
  stepsEnd,
  type Target,
  type Where,
  WHERES,
  wordLines,
} from "../../src/mgm/rebuilt";
import { newId } from "../api";
import { LayoutEditor } from "../LayoutEditor";
import { ChatbotDialog } from "../ChatbotDialog";
import { FileButton, Sections, Segmented, Slider, Tip } from "../controls";
import { MarkersButton } from "../ResolveMarkers";
import { SIDE_NAMES } from "../ItemMovesPicker";
import { Animation, type FormProps } from "./common";

const KINDS: [MoveKind, string][] = [["in", "Coming in"], ["move", "Moving"], ["emphasis", "Emphasis"], ["out", "Going"]];
const WHERE_NAMES: Record<Where, string> = { onto: "Onto", above: "Above", below: "Below", left: "Left of", right: "Right of", same: "In place of" };
// Moves that come in where they are, and may be put somewhere else to come in there.
const IN_PLACE: MoveId[] = ["appear", "fade-in", "pop-in", "grow-in"];

const round = (v: number) => Math.round(v * 100) / 100;

/** A place: next to a piece, or a point (as percentages of the frame). */
const TargetPicker: React.FC<{
  value: Target | undefined;
  pieces: Piece[];
  self: string;
  none?: string; // what no target means, if it can have none
  onChange: (t: Target | undefined) => void;
}> = ({ value, pieces, self, none, onChange }) => {
  const others = pieces.filter((p) => p.id !== self);
  const point = value && "x" in value ? value : null;
  const near = value && "piece" in value ? value : null;
  const kind = point ? "point" : near ? (near.where ?? "onto") : "none";
  return (
    <>
      <select
        value={kind}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "none") return onChange(undefined);
          if (v === "point") return onChange({ x: 0.5, y: 0.5 });
          onChange({ piece: near?.piece ?? others[0]?.id ?? "", where: v as Where });
        }}
      >
        {none && <option value="none">{none}</option>}
        {WHERES.map((w) => (
          <option key={w} value={w} disabled={!others.length}>{WHERE_NAMES[w]}…</option>
        ))}
        <option value="point">A point…</option>
      </select>
      {near && (
        <select value={near.piece} onChange={(e) => onChange({ ...near, piece: e.target.value })}>
          {others.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      )}
      {point && (
        <>
          <label>
            across
            <input type="number" min={-20} max={120} step={1} value={Math.round(point.x * 100)} onChange={(e) => onChange({ x: (Number(e.target.value) || 0) / 100, y: point.y })} />%
          </label>
          <label>
            down
            <input type="number" min={-20} max={120} step={1} value={Math.round(point.y * 100)} onChange={(e) => onChange({ x: point.x, y: (Number(e.target.value) || 0) / 100 })} />%
          </label>
        </>
      )}
    </>
  );
};

const SidePicker: React.FC<{ value: unknown; onChange: (s: Side) => void; dflt: Side }> = ({ value, onChange, dflt }) => (
  <select value={typeof value === "string" && (SIDES as string[]).includes(value) ? value : dflt} onChange={(e) => onChange(e.target.value as Side)}>
    {SIDES.map((s) => (
      <option key={s} value={s}>{SIDE_NAMES[s]}</option>
    ))}
  </select>
);

/** One step: which piece, which move, when, and the move's own settings. Folded, a line saying when, which piece and which move. */
const StepRow: React.FC<{
  step: Step;
  pieces: Piece[];
  at: number;
  first: boolean;
  last: boolean;
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<Step>) => void;
  onGap: (gap: number | undefined) => void;
  onAt: (at: number) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
}> = ({ step, pieces, at, first, last, open, onToggle, onChange, onGap, onAt, onMove, onRemove }) => {
  const m = step.move;
  const info = MOVES[m];
  const piece = pieces.find((q) => q.id === step.piece);
  const byLine = !!step.byLine && canGoByLine(piece, m);
  const target = (v: unknown) => (v && typeof v === "object" ? (v as Target) : undefined);
  const arrows = (
    <>
      <button className="nudge" title="Earlier in the list" disabled={first} onClick={() => onMove(-1)}>↑</button>
      <button className="nudge" title="Later in the list" disabled={last} onClick={() => onMove(1)}>↓</button>
      <button className="remove" title="Remove this step" onClick={onRemove}>×</button>
    </>
  );
  const toggle = (
    <button className="item-toggle step-toggle" aria-expanded={open} title={open ? "Fold this step" : "Open this step"} onClick={onToggle}>
      <span className="caret">{open ? "▾" : "▸"}</span>
      {!open && (
        <span className="item-summary">
          {round(at)}s · {piece?.name ?? "No piece"} · {info?.label ?? m}
          {byLine ? " line by line" : ""}
        </span>
      )}
    </button>
  );
  if (!open)
    return (
      <div className="step-row folded">
        <div className="step-head">
          {toggle}
          {arrows}
        </div>
      </div>
    );
  return (
    <div className="step-row">
      <div className="step-head">
        {toggle}
        <select value={step.piece} onChange={(e) => onChange({ piece: e.target.value })}>
          {pieces.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          value={m}
          title={info?.hint}
          onChange={(e) => {
            // Settings of the old move don't carry over: a fly-in's side isn't a fall's place.
            const move = e.target.value as MoveId;
            onChange({ move, from: undefined, to: undefined, path: undefined, bounce: undefined, turns: undefined, scale: undefined, seconds: undefined });
          }}
        >
          {KINDS.map(([k, label]) => (
            <optgroup key={k} label={label}>
              {MOVE_IDS.filter((id) => MOVES[id].kind === k).map((id) => (
                <option key={id} value={id}>{MOVES[id].label}</option>
              ))}
            </optgroup>
          ))}
        </select>
        {arrows}
      </div>
      <div className="step-fields">
        <label>
          at
          <input type="number" min={0} step={0.1} value={round(at)} onChange={(e) => onAt(Math.max(0, Number(e.target.value) || 0))} />s
        </label>
        {(info?.seconds ?? 0) > 0 || ["fall", "drop-in", "fall-out"].includes(m) ? (
          <label>
            takes
            <input
              type="number"
              min={0}
              step={0.1}
              placeholder={info.seconds ? String(info.seconds) : "auto"}
              value={typeof step.seconds === "number" ? round(step.seconds) : ""}
              onChange={(e) => onChange({ seconds: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)) })}
            />
            s
          </label>
        ) : null}
        {m === "fly-in" && (
          <label>
            from
            <select
              value={step.from && typeof step.from === "object" ? "point" : typeof step.from === "string" && (SIDES as string[]).includes(step.from) ? step.from : "bottom"}
              onChange={(e) => onChange({ from: e.target.value === "point" ? { x: 0.5, y: -0.2 } : (e.target.value as Side) })}
            >
              {SIDES.map((s) => (
                <option key={s} value={s}>{SIDE_NAMES[s]}</option>
              ))}
              <option value="point">A point (drag it in the layout)</option>
            </select>
            {step.from && typeof step.from === "object" && "x" in step.from && (
              <>
                <input type="number" step={1} value={Math.round(step.from.x * 100)} onChange={(e) => onChange({ from: { x: (Number(e.target.value) || 0) / 100, y: (step.from as { y: number }).y } })} />
                <input type="number" step={1} value={Math.round(step.from.y * 100)} onChange={(e) => onChange({ from: { x: (step.from as { x: number }).x, y: (Number(e.target.value) || 0) / 100 } })} />%
              </>
            )}
          </label>
        )}
        {m === "fly-out" && (
          <label>
            to <SidePicker value={step.to} dflt="bottom" onChange={(v) => onChange({ to: v })} />
          </label>
        )}
        {m === "shrink-out" && (
          <label>
            into
            <select value={typeof step.to === "string" ? step.to : "bottom"} onChange={(e) => onChange({ to: e.target.value as Step["to"] })}>
              {["bottom", "top", "left", "right", "centre"].map((s) => (
                <option key={s} value={s}>{s === "centre" ? "the middle" : `the ${s}`}</option>
              ))}
            </select>
          </label>
        )}
        {m === "grow-in" && (
          <label>
            from
            <select value={typeof step.from === "string" ? step.from : "bottom"} onChange={(e) => onChange({ from: e.target.value as Step["from"] })}>
              {["bottom", "top", "left", "right", "centre"].map((s) => (
                <option key={s} value={s}>{s === "centre" ? "the middle" : `the ${s}`}</option>
              ))}
            </select>
          </label>
        )}
        {IN_PLACE.includes(m) && (
          <label>
            where
            <TargetPicker value={target(step.from)} pieces={pieces} self={step.piece} none="Its place" onChange={(t) => onChange({ from: t })} />
          </label>
        )}
        {(m === "drop-in" || m === "glide-in") && (
          <label>
            from
            <TargetPicker value={target(step.from)} pieces={pieces} self={step.piece} none={m === "drop-in" ? "Straight above" : "Just below"} onChange={(t) => onChange({ from: t })} />
          </label>
        )}
        {(m === "move" || m === "fall") && (
          <label>
            to
            <TargetPicker value={target(step.to)} pieces={pieces} self={step.piece} onChange={(t) => onChange({ to: t })} />
          </label>
        )}
        {m === "move" && (
          <>
            <label>
              path
              <select value={step.path ?? "straight"} onChange={(e) => onChange({ path: e.target.value as Step["path"] })}>
                <option value="straight">Straight</option>
                <option value="arc">Arc</option>
              </select>
            </label>
            <label>
              size at the end
              <input type="number" min={0.1} max={5} step={0.1} value={step.scale ?? 1} onChange={(e) => onChange({ scale: Number(e.target.value) || 1 })} />×
            </label>
          </>
        )}
        {(m === "fall" || m === "drop-in") && (
          <label>
            bounce
            <select value={step.bounce ?? "small"} onChange={(e) => onChange({ bounce: e.target.value as Step["bounce"] })}>
              <option value="none">None</option>
              <option value="small">Small</option>
              <option value="big">Big</option>
            </select>
          </label>
        )}
        {["move", "fall", "drop-in", "spin", "fall-out"].includes(m) && (
          <label>
            turns
            <input type="number" step={0.05} value={step.turns ?? (m === "spin" ? 1 : 0)} onChange={(e) => onChange({ turns: Number(e.target.value) || 0 })} />
          </label>
        )}
        {(m === "move" || m === "fall") && !step.to && <span className="hint warn">Choose where it goes.</span>}
        {canGoByLine(piece, m) && (
          <>
            <label className="check" title="Each paragraph of the words in turn, as PowerPoint's By paragraph. The box stays where it is. Each line has its own time on the timeline and takes its own Resolve marker.">
              <input type="checkbox" checked={byLine} onChange={(e) => onChange({ byLine: e.target.checked || undefined })} /> One line at a time ({wordLines(piece).length} lines)
            </label>
            {byLine && (
              <label title="Changing it puts every line back at this gap, clearing lines' own times from markers or the timeline">
                every
                <input type="number" min={0} step={0.1} value={round(step.lineGap ?? LINE_GAP)} onChange={(e) => onGap(e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)))} />s
              </label>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export const RebuiltForm: React.FC<FormProps & { onDeck: (f: File) => void; onError: (e: string) => void }> = ({ props, set, onDeck, onError }) => {
  const p = props as RebuiltProps;
  const pieces = p.pieces ?? [];
  const steps = p.steps ?? [];
  const [layout, setLayout] = useState(false);
  const [chatbot, setChatbot] = useState(false);
  // One step open at a time, as every other list; the others fold to a line.
  const [openStep, setOpenStep] = useState<string | null>(() => steps[0]?.id ?? null);
  const end = stepsEnd(p);
  const needs = Math.ceil(end + 1.5);

  const setStep = (id: string, patch: Partial<Step>) => set({ steps: steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  // A time typed in becomes the step's own, replacing one dragged on the timeline.
  const setAt = (s: Step, at: number) => {
    const times = { ...(p.itemTimes ?? {}) };
    delete times[stepKey(s)];
    set({ steps: steps.map((x) => (x.id === s.id ? { ...x, at } : x)), itemTimes: times });
  };
  // A new gap between lines puts every line back on it: their own times go.
  const setGap = (s: Step, gap: number | undefined) => {
    const times = { ...(p.itemTimes ?? {}) };
    for (let i = 1; i < wordLines(pieces.find((q) => q.id === s.piece)).length; i++) delete times[lineKey(s, i)];
    set({ steps: steps.map((x) => (x.id === s.id ? { ...x, lineGap: gap, lineAts: undefined } : x)), itemTimes: Object.keys(times).length ? times : null });
  };
  const moveStep = (i: number, by: number) => {
    const next = [...steps];
    const [s] = next.splice(i, 1);
    next.splice(i + by, 0, s);
    set({ steps: next });
  };
  const addStep = () => {
    const last = steps[steps.length - 1];
    const piece = last?.piece ?? pieces[0]?.id;
    if (!piece) return;
    const id = newId();
    set({ steps: [...steps, { id, piece, move: "pulse", at: round(end ? end + 0.3 : 1) }] });
    setOpenStep(id);
  };

  return (
    <>
      <Sections
        content={
          <>
            <label>
              Slide <Tip text="Drop a .pptx anywhere in the window, or choose one, then click the slide to rebuild. Its pictures and words come in as separate pieces, with its own animation as the steps." />
            </label>
            {pieces.length ? (
              <p className="hint">
                {pieces.length} piece{pieces.length === 1 ? "" : "s"}: {pieces.map((q) => q.name).join(", ")}.
              </p>
            ) : (
              <p className="hint">No slide yet. Drop a .pptx anywhere in the window and click the slide to rebuild, or start with pictures in the layout.</p>
            )}
            {!!(props.leftOut as unknown[] | undefined)?.length && (
              <details className="hint">
                <summary>{(props.leftOut as unknown[]).length} thing{(props.leftOut as unknown[]).length === 1 ? "" : "s"} on the slide didn't come in</summary>
                {(props.leftOut as { name: string; why: string }[]).map((s, i) => (
                  <div key={i}>
                    {s.name}: {s.why}
                  </div>
                ))}
              </details>
            )}
            <PieceCaptions props={props} set={set} />
            <div className="slot-buttons">
              <FileButton small label={pieces.length ? "Rebuild another slide…" : "Choose a deck…"} accept=".pptx" onFile={onDeck} />
              <button onClick={() => setLayout(true)}>{pieces.length ? "Edit layout…" : "Start with pictures…"}</button>
            </div>
            {pieces.length > 0 && (
              <div className="slot-buttons">
                <button onClick={() => setChatbot(true)} title="Copy the slide into your own chatbot, and paste its plan for the steps back">
                  Animate with a chatbot…
                </button>
              </div>
            )}
            <label>
              Steps <Tip text="What each piece does, and when. A piece whose first step brings it in isn't there until then. Times can also be dragged on the timeline under the preview. Words with several lines can come in (or go, or be emphasised) one line at a time: tick One line at a time on the step, or split them into a piece per line in Edit layout." />
            </label>
            <div className="steps">
              {[...steps]
                .map((s, i) => ({ s, i }))
                .map(({ s, i }) => (
                  <StepRow
                    key={s.id}
                    step={s}
                    pieces={pieces}
                    at={stepAt(s, p.itemTimes)}
                    first={i === 0}
                    last={i === steps.length - 1}
                    open={openStep === s.id}
                    onToggle={() => setOpenStep(openStep === s.id ? null : s.id)}
                    onChange={(patch) => setStep(s.id, patch)}
                    onGap={(gap) => setGap(s, gap)}
                    onAt={(at) => setAt(s, at)}
                    onMove={(by) => moveStep(i, by)}
                    onRemove={() => set({ steps: steps.filter((x) => x.id !== s.id) })}
                  />
                ))}
            </div>
            <button onClick={addStep} disabled={!pieces.length}>Add a step</button>
            {layout && <LayoutEditor props={p} set={set} onClose={() => setLayout(false)} onError={onError} />}
            {chatbot && <ChatbotDialog props={p} set={set} onClose={() => setChatbot(false)} />}
          </>
        }
        timing={
          <>
            {steps.length > 0 && <MarkersButton type="rebuilt" props={props} set={set} />}
            {needs > p.durationInSeconds && (
              <p className="hint warn">
                The steps end at {round(end)}s; the graphic is {p.durationInSeconds}s.{" "}
                <button className="linkish" onClick={() => set({ durationInSeconds: needs })}>Make it {needs}s</button>
              </p>
            )}
            <Animation props={props} set={set} label="Whole slide" />
          </>
        }
        stage={
          <>
            <label>
              Layout <Tip text="Full screen, or a side panel over footage, as the Side panel's. Switching scales the pieces to fit and keeps their arrangement: rework it in Edit layout (or ask the chatbot to make it a column). Switching back scales them back." />
            </label>
            <Segmented
              value={p.layout ?? "full"}
              options={[
                ["full", "Full screen"],
                ["panel", "Side panel"],
              ]}
              onChange={(v) => set({ layout: v, ...refitTo(p, { ...p, layout: v }) })}
            />
            {p.layout === "panel" ? (
              <Segmented value={p.side ?? "left"} options={[["left", "Left"], ["right", "Right"]]} onChange={(v) => set({ side: v })} />
            ) : (
              <>
                <label>
                  Goes <Tip text="Over footage: no background, the pieces go straight over the video. Words and icons In white stay white (black if Colour is White); a shape behind them keeps them readable." />
                </label>
                <Segmented
                  value={p.backdrop ?? "brand"}
                  options={[
                    ["brand", "On the background"],
                    ["footage", "Over footage"],
                  ]}
                  onChange={(v) => set({ backdrop: v })}
                />
              </>
            )}
          </>
        }
        stageMore={
          p.layout === "panel" ? (
            <>
              <Slider
                label="Panel width"
                value={p.panelWidthPct ?? 36}
                min={20}
                max={100}
                step={1}
                fmt={(v) => (v === 100 ? "Full screen" : `${v}%`)}
                onChange={(v) => set({ panelWidthPct: v, ...refitTo(p, { ...p, panelWidthPct: v }) })}
              />
              <p className="hint">The panel slides in on the background with everything on it, over footage; moves stay inside its sides. A new width keeps each piece's size.</p>
            </>
          ) : null
        }
        moreSummary={p.layout === "panel" ? `Width ${p.panelWidthPct ?? 36}%` : undefined}
      />
    </>
  );
};
