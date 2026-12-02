// Small form controls shared by the content forms, and the Stage card and Content / Timing / Extras
// tabs every graphic's fields are split into.
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// Choices with long names get the whole width, under their label; the rest sit beside it.
const segIsLong = (options: [string, string][]) => {
  const fit = options.length <= 2 ? 15 : options.length === 3 ? 8 : 6;
  return options.length > 4 || options.some(([, l]) => l.length > fit);
};

export const Segmented: React.FC<{ value: string; options: [string, string][]; onChange: (v: any) => void }> = ({ value, options, onChange }) => (
  <div className={`seg${segIsLong(options) ? " long" : ""}`}>
    {options.map(([v, l]) => (
      <button key={v} className={v === value ? "on" : ""} onClick={() => onChange(v)}>
        {l}
      </button>
    ))}
  </div>
);

// The nine places on the screen, in the order they're laid out.
const PLACES: [string, string][] = [
  ["topLeft", "Top left"], ["topCenter", "Top centre"], ["topRight", "Top right"],
  ["centerLeft", "Centre left"], ["center", "Centre"], ["centerRight", "Centre right"],
  ["lowerLeft", "Lower left"], ["lowerCenter", "Lower centre"], ["lowerRight", "Lower right"],
];

/** Where something sits, as a little screen to click on. */
export const PositionGrid: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => (
  <div className="pos-grid" role="radiogroup" aria-label="Position">
    {PLACES.map(([v, l]) => (
      <button key={v} className={v === value ? "on" : ""} role="radio" aria-checked={v === value} aria-label={l} title={l} onClick={() => onChange(v)} />
    ))}
  </div>
);

/** How many decimals a slider's step has, so −/+ land on round values (0.1 + 0.2 is 0.30000000000000004). */
const decimalsOf = (step: number) => (String(step).split(".")[1] ?? "").length;
/** A value moved to the nearest step from `min` and kept within the slider. */
export const onStep = (v: number, min: number, max: number, step: number) => {
  const d = decimalsOf(step);
  const stepped = step > 0 ? min + Math.round((v - min) / step) * step : v;
  return Number(Math.min(max, Math.max(min, stepped)).toFixed(d));
};
/** The first number in a slider's shown value ("36%", "2.5s", "×1.2"), or null. */
const shownNumber = (text: string) => {
  const m = text.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
};
/**
 * How many shown units make one of the slider's: the ratio between what `fmt` shows and the value, from points along
 * the slider that show a number (100% for 1 is 100; 36% for 36 is 1; "Solid" at one end is skipped), or null when it
 * only ever shows words ("Neat", "A little"), which can't be typed.
 */
export const shownRatio = (fmt: (v: number) => string, min: number, max: number, step: number) => {
  for (const v of [max, min + (max - min) / 2, min + step, max - step, min]) {
    if (v === 0) continue;
    const shown = shownNumber(fmt(v));
    if (shown !== null && shown !== 0) return Math.abs(shown / v);
  }
  return null;
};
/** A number typed in the units the slider shows, back to its value, or null if it isn't a number. */
export const typedValue = (typed: string, fmt: (v: number) => string, min: number, max: number, step: number) => {
  const n = shownNumber(typed);
  const ratio = shownRatio(fmt, min, max, step);
  if (n === null || ratio === null) return null;
  return onStep(n / ratio, min, max, step);
};

/** A small − or + that moves the slider a step, and keeps going while it's held. */
const StepButton: React.FC<{ dir: -1 | 1; label: string; disabled?: boolean; onStep: () => void }> = ({ dir, label, disabled, onStep: stepOnce }) => {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(stepOnce);
  latest.current = stepOnce;
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const repeat = (wait: number) => {
    timer.current = setTimeout(() => {
      latest.current();
      repeat(60);
    }, wait);
  };
  return (
    <button
      type="button"
      className="slider-step"
      aria-label={label}
      title={label}
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        latest.current();
        repeat(400);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          latest.current();
        }
      }}
    >
      {dir < 0 ? "−" : "+"}
    </button>
  );
};

export const Slider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
  onChange: (v: number) => void;
  /** Greyed, with `title` saying why: on the Stage card, a setting that doesn't apply keeps its place. */
  disabled?: boolean;
  title?: string;
}> = ({ label, value, min, max, step, fmt, onChange, disabled, title }) => {
  // −/+ move a step (held, they repeat); the value can be clicked and typed, in the units it shows (2 Dec 2026).
  const [typing, setTyping] = useState<string | null>(null);
  const typeable = shownRatio(fmt, min, max, step) !== null;
  const nudge = (dir: -1 | 1) => {
    const next = onStep(value + dir * step, min, max, step);
    if (next !== value) onChange(next);
  };
  const commit = () => {
    if (typing !== null) {
      const v = typedValue(typing, fmt, min, max, step);
      if (v !== null && v !== value) onChange(v);
    }
    setTyping(null);
  };
  return (
    <div className={`slider${disabled ? " off" : ""}`} title={title} role="group" aria-label={label}>
      <span className="slider-name">{label}</span>
      <span className="slider-track">
        <StepButton dir={-1} label={`Less ${label.toLowerCase()}`} disabled={disabled || value <= min} onStep={() => nudge(-1)} />
        <input type="range" aria-label={label} min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
        <StepButton dir={1} label={`More ${label.toLowerCase()}`} disabled={disabled || value >= max} onStep={() => nudge(1)} />
      </span>
      {disabled ? (
        <span className="slider-value">–</span>
      ) : typing !== null ? (
        <input
          className="slider-value slider-typed"
          autoFocus
          value={typing}
          aria-label={`${label}, typed`}
          onChange={(e) => setTyping(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setTyping(null);
          }}
        />
      ) : typeable ? (
        <button type="button" className="slider-value slider-edit" title="Click to type a value" onClick={() => setTyping(String(shownNumber(fmt(value)) ?? ""))}>
          {fmt(value)}
        </button>
      ) : (
        <span className="slider-value">{fmt(value)}</span>
      )}
    </div>
  );
};

/** A file chooser as a small button. */
export const FileButton: React.FC<{ label: string; accept: string; onFile: (f: File) => void; small?: boolean }> = ({ label, accept, onFile, small }) => (
  <label className={`filebtn${small ? " small" : ""}`}>
    {label}
    <input
      type="file"
      accept={accept}
      hidden
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) onFile(f);
        e.target.value = "";
      }}
    />
  </label>
);

/** A field's label with a small button at the far end of its line (Import from .pptx…). */
export const LabelRow: React.FC<{ label: React.ReactNode; children: React.ReactNode }> = ({ label, children }) => (
  <div className="label-row">
    <label>{label}</label>
    {children}
  </div>
);

/** A small heading inside a section, where it covers several kinds of thing. */
export const SubHead: React.FC<{ children: React.ReactNode }> = ({ children }) => <h3 className="sub-head">{children}</h3>;

/** Something worth knowing, kept out of the way until it's wanted. */
/**
 * A "?" that says more: click it (or Enter) and a note opens beside it; a click anywhere else or Esc closes it
 * (16 Nov 2026: it was a hover title only, slow to show and doing nothing on a click). Many sit inside a field's
 * label, so a click on it mustn't reach the field. The note is placed on the page itself, so a scrolling panel
 * doesn't cut it off.
 */
export const Tip: React.FC<{ text: string }> = ({ text }) => {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!at) return;
    const close = (e: Event) => !ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.(".tip-note") && setAt(null);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Only the note closes, not the dialog it's in.
      e.preventDefault();
      setAt(null);
    };
    document.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", esc, true);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", esc, true);
      window.removeEventListener("scroll", close, true);
    };
  }, [at]);
  const toggle = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (at) return setAt(null);
    const r = ref.current!.getBoundingClientRect();
    const width = 280;
    setAt({ left: Math.max(8, Math.min(window.innerWidth - width - 8, r.left + r.width / 2 - width / 2)), top: r.bottom + 6 });
  };
  return (
    <span
      ref={ref}
      className={`tip${at ? " on" : ""}`}
      role="button"
      tabIndex={0}
      aria-label={text}
      aria-expanded={!!at}
      onClick={toggle}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && toggle(e)}
    >
      ?
      {at &&
        // On the page itself: inside a panel, a transform or scroll would hide or move it.
        createPortal(
          <span className="tip-note" role="tooltip" style={{ left: at.left, top: at.top }} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => (e.preventDefault(), e.stopPropagation())}>
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
};

export const ANIMATIONS: [string, string][] = [["inOut", "In + out"], ["in", "In only"], ["out", "Out only"], ["none", "None"]];

export type SectionId = "content" | "timing" | "extras";

// What the page puts round every graphic's fields: the Stage card's shared parts (colour, background, duration, text
// size, Move and size), what sits between it and the tabs, the tab showing, and a short note on a tab.
export const SectionsContext = createContext<{
  tab: SectionId;
  setTab: (id: SectionId) => void;
  timing?: React.ReactNode;
  extras?: React.ReactNode;
  extrasNote?: React.ReactNode;
  timingNote?: React.ReactNode;
  /** The Stage card's heading, right side: the colour's name and the export format. */
  stageHead?: React.ReactNode;
  /** Optional Brand Profile switcher shown at the top of the Stage card when multiple brands exist. */
  brandPicker?: React.ReactNode;
  swatches?: React.ReactNode;
  /** Background and duration, on one line; the drawer's button goes at its end. */
  stageRow?: React.ReactNode;
  textSize?: React.ReactNode;
  /** Optional per-graphic Font selector when enabled by the active Brand Profile. */
  fontPicker?: React.ReactNode;
  /** Move and size, in the drawer. */
  place?: React.ReactNode;
  moreOpen?: boolean;
  setMoreOpen?: (open: boolean) => void;
  /** Between the Stage card and the tabs: Points or Eras, Edit in Slide Rebuilder. */
  between?: React.ReactNode;
}>({ tab: "content", setTab: () => {} });

const TABS: [SectionId, string][] = [
  ["content", "Content"],
  ["timing", "Timing"],
  ["extras", "Extras"],
];

/**
 * A graphic's fields: the Stage card (26 Nov 2026, docs/plan-ui-stage.md), always in view at the top, with the frame's
 * settings, and under it the tabs Content (what it says and shows, with how each part looks beside it), Timing (when,
 * and how things come in) and Extras. `stage` is the graphic's own first rows on the card (its layout); `stageMore`
 * goes in the card's drawer (sizes, places), with `moreSummary` on its button. Pass null, not an empty fragment, when
 * there's nothing for the drawer. Hidden tabs stay mounted, so nothing in them is lost.
 */
export const Sections: React.FC<{ content: React.ReactNode; timing?: React.ReactNode; stage?: React.ReactNode; stageMore?: React.ReactNode; moreSummary?: string }> = ({
  content,
  timing,
  stage,
  stageMore,
  moreSummary,
}) => {
  const shared = useContext(SectionsContext);
  const notes: Partial<Record<SectionId, React.ReactNode>> = { timing: shared.timingNote, extras: shared.extrasNote };
  const body: Record<SectionId, React.ReactNode> = {
    content,
    timing: (
      <>
        {shared.timing}
        {timing}
      </>
    ),
    extras: shared.extras,
  };
  const hasMore = !!stageMore || !!shared.place;
  const open = hasMore && !!shared.moreOpen;
  // The tab bar sticks just under the card (styles.css), so it needs the card's height. A card taller than 40% of the
  // column (its drawer open over footage, say) isn't pinned, so the tabs always keep room: it scrolls with the rest.
  // Nor is it on a short window (styles.css). Either way the tab bar sticks at the top instead: whether the card is
  // pinned is read from the page, so the stylesheet's rule and this one can't disagree.
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = card.current;
    const column = el?.parentElement;
    if (!el || !column) return;
    const fit = () => {
      el.classList.toggle("unpinned", el.offsetHeight > column.clientHeight * 0.4);
      const pinned = getComputedStyle(el).position === "sticky";
      column.style.setProperty("--stage-h", pinned ? `${el.offsetHeight}px` : "0px");
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    watch.observe(column);
    return () => watch.disconnect();
  }, []);
  return (
    <>
      <section className="stage-card" ref={card} aria-label="Stage">
        <div className="stage-head">
          <span className="stage-title">Stage</span>
          <span className="stage-facts">{shared.stageHead}</span>
        </div>
        <div className="props stage-body">
          {/* The same rows on every graphic, in the same places (greyed where they don't apply); the graphic's own
              rows (its layout) come after them, so switching graphics doesn't move these. */}
          {shared.brandPicker}
          {shared.swatches}
          <div className="stage-row">
            {shared.stageRow}
            <button
              className={`stage-more-button${open ? " on" : ""}`}
              aria-expanded={open}
              disabled={!hasMore}
              title={hasMore ? "Size and place: more of the frame's settings" : "Nothing to size or place on this graphic"}
              onClick={() => shared.setMoreOpen?.(!open)}
            >
              {(hasMore && moreSummary) || "Size and place"} <span className="caret">{open ? "▴" : "▾"}</span>
            </button>
          </div>
          {shared.textSize}
          {shared.fontPicker}
          {stage && <div className="stage-own props">{stage}</div>}
          {open && (
            <div className="stage-more props">
              {stageMore}
              {shared.place}
            </div>
          )}
        </div>
      </section>
      {shared.between}
      <section className="form-tabs">
        <div className="tab-bar" role="tablist">
          {TABS.map(([id, title]) => (
            <button key={id} role="tab" aria-selected={shared.tab === id} className={shared.tab === id ? "on" : ""} onClick={() => shared.setTab(id)}>
              {title}
              {notes[id] && <span className="tab-note">{notes[id]}</span>}
            </button>
          ))}
        </div>
        {TABS.map(([id]) => (
          <div key={id} className="tab-body props" role="tabpanel" hidden={shared.tab !== id}>
            {body[id]}
          </div>
        ))}
      </section>
    </>
  );
};

/** A group of settings inside a tab that folds to one line saying what's set (the colours). */
export const Group: React.FC<{ title: string; summary?: React.ReactNode; children: React.ReactNode }> = ({ title, summary, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className={`group${open ? " open" : ""}`}>
      <button className="group-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="caret">{open ? "▾" : "▸"}</span>
        <strong>{title}</strong>
        {!open && summary && <span className="item-summary">{summary}</span>}
      </button>
      {open && <div className="group-body props">{children}</div>}
    </div>
  );
};

/** One of a list (a stat, a chart, a slide) that folds to a single line when you're not editing it. */
export const ItemCard: React.FC<{
  title?: React.ReactNode;
  summary: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  actions?: React.ReactNode;
  lead?: React.ReactNode; // beside the caret, such as a thumbnail
  children: React.ReactNode;
}> = ({ title, summary, open, onToggle, actions, lead, children }) => (
  <div className={`stat-card item-card${open ? " open" : ""}`}>
    <div className="stat-head">
      <button className="item-toggle" aria-expanded={open} onClick={onToggle}>
        <span className="caret">{open ? "▾" : "▸"}</span>
        {lead}
        {title && <strong>{title}</strong>}
        {(!open || !title) && <span className="item-summary">{summary}</span>}
      </button>
      {actions && <span className="item-actions">{actions}</span>}
    </div>
    {open && <div className="card-body props">{children}</div>}
  </div>
);
