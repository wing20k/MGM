// The dialogs that open from a deck: slides, text, tables, charts and recent
// decks, each with the deck's suggestions at the top.

import React from "react";
import type { GraphicType } from "../src/mgm/registry";
import { BUILD_GAP } from "./builds";
import { type DeckInfo, slideTitle, type Suggestion, suggestFor } from "./suggest";
import { Segmented } from "./controls";
import type { BuildMode, Deck, DeckChart, DeckTable, RecentDeck, Slide, SlidePicture } from "./deck";

/** A dialog that closes when you click outside it. */
const Modal: React.FC<{ wide?: boolean; onClose: () => void; children: React.ReactNode }> = ({ wide, onClose, children }) => (
  <div className="modal" onClick={onClose}>
    <div className={`modal-body${wide ? " wide" : ""}`} onClick={(e) => e.stopPropagation()}>
      {children}
    </div>
  </div>
);

// The last .pptx's suggestions, and whether they're showing.
export type Suggest = {
  info: { slides: DeckInfo[]; charts: DeckChart[] };
  open: boolean;
  onToggle: () => void;
  onApply: (s: Suggestion, n: number) => void;
};

/** At the top of a deck's pickers: graphics that might suit each slide. */
const SuggestionList: React.FC<Suggest & { thumbs?: Record<number, string> }> = ({ info, thumbs, open, onToggle, onApply }) => {
  const rows = info.slides
    .map((sl) => {
      const charts = info.charts.map((c, index) => ({ index, title: c.title || c.series, slide: c.slide })).filter((c) => c.slide === sl.n);
      return { sl, list: suggestFor(sl, charts), title: slideTitle(sl) };
    })
    .filter((r) => r.list.length);
  return (
    <div className="suggestions">
      <button className={`sugg-toggle${open ? " on" : ""}`} onClick={onToggle} disabled={!rows.length}>
        {!rows.length ? "No suggestions for this deck" : open ? "Hide suggestions" : `Suggestions for ${rows.length} slide${rows.length === 1 ? "" : "s"}`}
      </button>
      {open && rows.length > 0 && (
        <>
          <p className="hint">Graphics that might suit each slide, with the slide's own words in them. Click one to open it, then check and edit it.</p>
          <div className="sugg-list">
            {rows.map(({ sl, list, title }) => (
              <div key={sl.n} className="sugg-row">
                <span className="n">{sl.n}</span>
                {thumbs?.[sl.n] && <img src={thumbs[sl.n]} alt="" loading="lazy" />}
                <span className="sugg-title">{title}</span>
                <span className="chips">
                  {list.map((sg, k) => (
                    <button key={k} className="chip" onClick={() => onApply(sg, sl.n)}>
                      {sg.label}
                    </button>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

/** A deck's slide pictures: pick slides for the full-screen slide, or the page with a chart on. */
export const DeckPicker: React.FC<{
  deck: Deck;
  forChart: boolean;
  picturesOnly?: boolean; // for the carousel, side panel and Pictures: slide pictures, no builds or suggestions
  suggest: Suggest | null;
  onChange: (deck: Deck) => void;
  onChartPage: (url: string) => void;
  onAdd: () => void;
  onPictures: (n: number) => void; // open a slide's separate pictures (a .pptx)
  onPickedPictures: () => void; // or those of all the picked slides, together
  onRebuild?: (n: number, url: string) => void; // for a rebuilt slide: the one slide to take apart
  onClose: () => void;
}> = ({ deck, forChart: chartPage, picturesOnly, suggest, onChange, onChartPage, onAdd, onPictures, onPickedPictures, onRebuild, onClose }) => {
  // Picking one page (a chart's, or the slide to rebuild) rather than several slides.
  const forChart = chartPage || !!onRebuild;
  return (
  <Modal wide onClose={onClose}>
    <h2>{onRebuild ? "Pick the slide to rebuild" : forChart ? "Pick the page with the chart" : "Pick slides"}</h2>
    <p className="hint">
      {onRebuild
        ? "Click it to take it apart: its pictures and words come in as separate pieces, with its own animation."
        : forChart
          ? "Click it to use it."
          : "Click slides to choose them. They're added in deck order, after any slides already there."}
    </p>
    {!forChart && !picturesOnly && suggest && <SuggestionList {...suggest} thumbs={Object.fromEntries(deck.slides.map((d) => [d.n, d.url]))} />}
    {!forChart && (
      <div className="deck-actions">
        <button onClick={() => onChange({ ...deck, picked: deck.slides.map((s) => s.n) })}>Select all</button>
        <button onClick={() => onChange({ ...deck, picked: [] })}>Select none</button>
      </div>
    )}
    {!forChart && deck.pictures && Object.values(deck.pictures).some((c) => c.total > 0) && (
      <p className="hint">
        A slide's <strong>pictures</strong> button takes the separate pictures out of it{picturesOnly ? "" : ", to make a carousel or show side by side"}.
        For several slides, click them and use <strong>Pictures from these slides</strong>.
      </p>
    )}
    <div className="deck-grid">
      {deck.slides.map((s) => {
        const on = deck.picked.includes(s.n);
        const pics = deck.pictures?.[s.n];
        // Worth offering unless the only picture is decoration (a background or logo).
        const offer = !forChart && pics && pics.total > 0 && pics.total > pics.decoration;
        return (
          <div key={s.n} className="deck-tile">
          <button
            className={`deck-slide${on ? " on" : ""}`}
            onClick={() => {
              if (onRebuild) return onRebuild(s.n, s.url);
              if (forChart) return onChartPage(s.url);
              onChange({ ...deck, picked: on ? deck.picked.filter((n) => n !== s.n) : [...deck.picked, s.n] });
            }}
          >
            <img src={s.url} alt="" loading="lazy" />
            <span className="n">{s.n}</span>
            {!forChart && !picturesOnly && deck.builds?.[s.n] && (
              <span className="builds">
                {deck.builds[s.n].steps.length - 1} build{deck.builds[s.n].steps.length === 2 ? "" : "s"}
              </span>
            )}
            {!forChart && !picturesOnly && deck.textAs === "reveals" && deck.text && !deck.text[s.n] && deck.builds && !deck.builds[s.n] && (
              // Its text couldn't be split from the picture, so it comes in finished.
              <span className="builds" title="Pictures or a busy layout get in the way of finding its lines. Add reveals by hand in Callouts.">no text reveals</span>
            )}
          </button>
          {offer && (
            <button className="deck-pics" title="Take the separate pictures out of this slide" onClick={() => onPictures(s.n)}>
              {pics!.total} picture{pics!.total === 1 ? "" : "s"}
            </button>
          )}
          </div>
        );
      })}
    </div>
    <div className="deck-actions sticky">
      {!forChart && !picturesOnly && <BuildChoice deck={deck} onChange={(patch) => onChange({ ...deck, ...patch })} />}
      {!forChart && (
        <button
          className="primary"
          disabled={!deck.picked.length || (!picturesOnly && (!deck.builds || (deck.textAs === "reveals" && !deck.text)))}
          onClick={onAdd}
        >
          Add {deck.picked.length || ""} {picturesOnly ? "image" : "slide"}{deck.picked.length === 1 ? "" : "s"}
        </button>
      )}
      {!forChart && deck.pictures && Object.values(deck.pictures).some((c) => c.total > 0) && (
        <button
          disabled={!deck.picked.some((n) => deck.pictures?.[n]?.total)}
          title="See the separate pictures on the slides you've clicked, all together, to tick the ones you want"
          onClick={onPickedPictures}
        >
          Pictures from {deck.picked.length > 1 ? `these ${deck.picked.length} slides` : "these slides"}…
        </button>
      )}
      <button onClick={onClose}>Cancel</button>
    </div>
  </Modal>
  );
};

// 2 → "2"; 2, 5, 7 → "2, 5 and 7".
const listOf = (ns: number[]) => (ns.length < 2 ? ns.join("") : `${ns.slice(0, -1).join(", ")} and ${ns[ns.length - 1]}`);

/**
 * The separate pictures on one or more slides of a .pptx: tick the ones wanted
 * (pictures that look like decoration start unticked, with why) and make a carousel
 * of them, or show them one at a time on the full-screen slide, each cropped as it
 * is on the slide, or show up to three side by side on the Pictures graphic. From the
 * side panel's images, they're added to those instead.
 */
export const PicturePicker: React.FC<{
  slides: number[];
  empty?: number[]; // slides with no separate pictures
  repeats?: number; // how many were left out as the same picture on an earlier slide
  pictures: SlidePicture[];
  skipped: { name: string; why: string }[];
  onMake: (pictures: SlidePicture[], altAsCaptions: boolean) => void;
  onShow: (pictures: SlidePicture[], altAsCaptions: boolean) => void;
  onSide: (pictures: SlidePicture[], altAsCaptions: boolean) => void;
  sideRoom: number; // how many more the Pictures graphic has room for
  sideFirst?: boolean; // opened from the Pictures graphic, so that's the main button
  onPanel?: (pictures: SlidePicture[], altAsCaptions: boolean) => void;
  onBack: () => void;
  onClose: () => void;
}> = ({ slides, empty = [], repeats = 0, pictures, skipped, onMake, onShow, onSide, sideRoom, sideFirst, onPanel, onBack, onClose }) => {
  const [ticked, setTicked] = React.useState(() => new Set(pictures.flatMap((p, i) => (p.decoration ? [] : [i]))));
  const [altCaptions, setAltCaptions] = React.useState(false);
  const chosen = pictures.filter((_, i) => ticked.has(i));
  const anyAlt = pictures.some((p) => p.alt);
  const toggle = (i: number) => setTicked((t) => {
    const next = new Set(t);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    return next;
  });
  return (
    <Modal wide onClose={onClose}>
      <h2>Pictures on slide{slides.length === 1 ? "" : "s"} {listOf(slides)}</h2>
      <p className="hint">
        Tick the pictures you want; they come in this order, cropped as they are on the slide (Crop on each one resets it to the whole picture).
        {pictures.some((p) => p.decoration) && " Ones that look like decoration start unticked: tick them if you want them."}
      </p>
      {pictures.length > 1 && (
        <div className="deck-actions">
          <button onClick={() => setTicked(new Set(pictures.map((_, i) => i)))}>Select all</button>
          <button onClick={() => setTicked(new Set())}>Select none</button>
        </div>
      )}
      {pictures.length ? (
        <div className="deck-grid pics-grid">
          {pictures.map((p, i) => {
            const on = ticked.has(i);
            const k = p.crop;
            return (
              <button key={i} className={`deck-slide pic${on ? " on" : ""}`} title={p.alt || p.name} onClick={() => toggle(i)}>
                <img
                  src={p.url}
                  alt={p.alt}
                  loading="lazy"
                  style={k ? ({ objectViewBox: `inset(${k.t * 100}% ${k.r * 100}% ${k.b * 100}% ${k.l * 100}%)` } as React.CSSProperties) : undefined}
                />
                <span className="n">{slides.length > 1 ? `Slide ${p.slide}` : i + 1}</span>
                {p.why && <span className="builds">{p.why}</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="hint warn">No separate pictures on this slide.</p>
      )}
      {empty.length > 0 && pictures.length > 0 && (
        <p className="hint warn">No separate pictures on slide{empty.length === 1 ? "" : "s"} {listOf(empty)}.</p>
      )}
      {repeats > 0 && (
        <p className="hint">{repeats === 1 ? "A picture that's" : `${repeats} pictures that are`} also on an earlier slide {repeats === 1 ? "is" : "are"} shown once.</p>
      )}
      {skipped.length > 0 && (
        <p className="hint">
          Left out: {skipped.map((s) => `${s.name} (${s.why})`).join("; ")}.
        </p>
      )}
      {!onPanel && chosen.length > sideRoom && (
        <p className="hint">
          {sideRoom < 3
            ? `Side by side has room for ${sideRoom} more: the Pictures graphic already has ${3 - sideRoom}.`
            : "Side by side takes up to three: untick some to use it."}
        </p>
      )}
      <div className="deck-actions sticky">
        {anyAlt && (
          <label className="check">
            <input type="checkbox" checked={altCaptions} onChange={(e) => setAltCaptions(e.target.checked)} /> Use their alt text as captions
          </label>
        )}
        {onPanel ? (
          <button className="primary" disabled={!chosen.length} onClick={() => onPanel(chosen, altCaptions)}>
            Add {chosen.length || ""} to the side panel
          </button>
        ) : (
          <>
            <button className={sideFirst ? "" : "primary"} disabled={!chosen.length} onClick={() => onMake(chosen, altCaptions)}>
              Make a carousel{chosen.length ? ` of ${chosen.length}` : ""}
            </button>
            <button
              className={sideFirst ? "primary" : ""}
              disabled={!chosen.length || chosen.length > sideRoom}
              title="Up to four pictures together on the screen, on the Pictures graphic (nine if it's set to Grid)"
              onClick={() => onSide(chosen, altCaptions)}
            >
              Show side by side
            </button>
            <button disabled={!chosen.length} title="Each picture as its own slide on Slides, one after another, with a caption if you add one" onClick={() => onShow(chosen, altCaptions)}>
              Show one at a time
            </button>
          </>
        )}
        <button onClick={onBack}>Back to the slides</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
};

/** A .pptx's slides as text, to fill the current graphic from one. */
export const SlidePicker: React.FC<{ slides: Slide[]; type: GraphicType; suggest: Suggest | null; onPick: (s: Slide) => void; onPictures?: () => void; onClose: () => void }> = ({
  slides,
  type,
  suggest,
  onPick,
  onPictures,
  onClose,
}) => (
  <Modal onClose={onClose}>
    <h2>Pick a slide</h2>
    <p className="hint">
      {type === "popupBox"
        ? "Its first line replaces the current text."
        : type === "quote"
          ? "Its text becomes the quote; a last line starting with a dash becomes the attribution."
          : type === "stats"
            ? "Lines starting with a number (18% less energy) become stats, up to three."
              : type === "framed"
                ? "Each line becomes a statement."
              : type === "timeline"
                ? "Lines starting with a date become points (a date on its own takes the next line as its words)."
                : "Its first line becomes the heading and the rest the bullets."}{" "}
      Edit it afterwards.
    </p>
    {onPictures && (
      <button className="linkish" onClick={onPictures}>Use this deck's images instead</button>
    )}
    {suggest && <SuggestionList {...suggest} />}
    {slides.map((s) => (
      <button key={s.n} className="slide" onClick={() => onPick(s)} disabled={!s.lines.length}>
        <span className="n">{s.n}</span>
        <span>
          {s.lines.length ? s.lines.slice(0, 6).map((l, i) => <div key={i} className={i === 0 ? "first" : ""}>{l}</div>) : <em className="muted">No text</em>}
          {s.lines.length > 6 && <div className="muted">+{s.lines.length - 6} more</div>}
        </span>
      </button>
    ))}
    <button onClick={onClose}>Cancel</button>
  </Modal>
);

export const RecentDecks: React.FC<{ decks: RecentDeck[]; onOpen: (d: RecentDeck) => void; onClose: () => void }> = ({ decks, onOpen, onClose }) => (
  <Modal onClose={onClose}>
    <h2>Recent decks</h2>
    <p className="hint">Decks imported on this Mac, newest first. Opening one is the same as dropping it here.</p>
    {decks.length ? (
      decks.map((d) => (
        <button key={d.file} className="slide" onClick={() => onOpen(d)}>
          <span>
            <div className="first">{d.name}</div>
            <div className="muted">{new Date(d.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</div>
          </span>
        </button>
      ))
    ) : (
      <p className="muted">None yet. Import or drop a deck and it'll be here next time.</p>
    )}
    <button onClick={onClose}>Cancel</button>
  </Modal>
);

export const TablePicker: React.FC<{ tables: DeckTable[]; suggest: Suggest | null; onPick: (t: DeckTable) => void; onClose: () => void }> = ({
  tables,
  suggest,
  onPick,
  onClose,
}) => (
  <Modal onClose={onClose}>
    <h2>Pick a table</h2>
    {tables.length ? (
      <p className="hint">Its rows replace the table, and the slide's title becomes the title. Edit them afterwards.</p>
    ) : (
      <p className="hint warn">That deck has no PowerPoint tables in it. A table that's a picture can't be read: type or paste it instead.</p>
    )}
    {suggest && <SuggestionList {...suggest} />}
    {tables.map((t, i) => (
      <button key={i} className="slide" onClick={() => onPick(t)}>
        <span className="n">{t.slide}</span>
        <span>
          <div className="first">
            {t.title || "Untitled"} <span className="muted">· {t.rows.length} rows, {t.rows[0]?.length ?? 0} columns</span>
          </div>
          {t.rows.slice(0, 4).map((r, j) => (
            <div key={j} className="table-preview">{r.join("  ·  ")}</div>
          ))}
          {t.rows.length > 4 && <div className="muted">+{t.rows.length - 4} more</div>}
        </span>
      </button>
    ))}
    <button onClick={onClose}>Cancel</button>
  </Modal>
);

export const ChartPicker: React.FC<{ charts: DeckChart[]; suggest: Suggest | null; onPick: (c: DeckChart) => void; onClose: () => void }> = ({
  charts,
  suggest,
  onPick,
  onClose,
}) => (
  <Modal onClose={onClose}>
    <h2>Pick a chart</h2>
    {charts.length ? (
      <p className="hint">Its numbers replace the data. A bar or line chart brings all its series; a pie, the first.</p>
    ) : (
      <p className="hint warn">That deck has no PowerPoint charts with numbers in. If the chart is a picture, use Picture instead.</p>
    )}
    {suggest && <SuggestionList {...suggest} />}
    {charts.map((c, i) => (
      <button key={i} className="slide" onClick={() => onPick(c)}>
        <span className="n">{c.slide}</span>
        <span>
          <div className="first">
            {c.title || c.series || "Untitled chart"} <span className="muted">· {c.kind}{c.seriesCount > 1 ? (c.kind === "pie" ? ` · first of ${c.seriesCount} series` : ` · ${c.seriesCount} series`) : ""}</span>
          </div>
          {c.points.slice(0, 5).map((p, j) => (
            <div key={j}>
              {p.label}: {p.value}
              {c.percent ? "%" : ""}
            </div>
          ))}
          {c.points.length > 5 && <div className="muted">+{c.points.length - 5} more</div>}
        </span>
      </button>
    ))}
    <button onClick={onClose}>Cancel</button>
  </Modal>
);

const BUILD_MODES: [BuildMode, string][] = [
  ["reveals", "Reveals"],
  ["steps", "A slide per step"],
  ["final", "Finished slide"],
];

const BUILD_HINTS: Record<BuildMode, string> = {
  reveals: `One slide each, with a reveal over each build, ${BUILD_GAP} s apart. Change or remove them in Callouts.`,
  steps: "Each build step comes in as its own slide, with the graphic's transition between them.",
  final: "The finished slide, with nothing hidden. Add reveals yourself in Callouts.",
};

/** "Slide 4", "Slides 2, 5 and 7", "Slides 2–9 and 12": runs of three or more as ranges. */
const list = (ns: number[]) => {
  const parts: string[] = [];
  for (let i = 0; i < ns.length; ) {
    let j = i;
    while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++;
    if (j - i >= 2) parts.push(`${ns[i]}–${ns[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(ns[k]));
    i = j + 1;
  }
  const one = ns.length === 1;
  return `${one ? "Slide" : "Slides"} ${parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`}`;
};

const TEXT_MODES: [Deck["textAs"], string][] = [
  ["none", "As they are"],
  ["reveals", "Reveal the text"],
];

/** In the deck picker: how picked slides with builds come in, and whether the others' text is revealed. */
const BuildChoice: React.FC<{ deck: Deck; onChange: (patch: Partial<Deck>) => void }> = ({ deck, onChange }) => (
  <>
    {!deck.builds ? (
      <p className="hint build-choice">Checking the deck's builds…</p>
    ) : deck.buildsNote ? (
      <p className="hint warn build-choice">{deck.buildsNote}</p>
    ) : (
      <BuildsPart deck={deck} onChange={onChange} />
    )}
    <TextPart deck={deck} onChange={onChange} />
  </>
);

const TextPart: React.FC<{ deck: Deck; onChange: (patch: Partial<Deck>) => void }> = ({ deck, onChange }) => {
  if (!deck.text) return deck.picked.length ? <p className="hint build-choice">Finding the text on each slide…</p> : null;
  const picked = [...deck.picked].sort((a, b) => a - b).filter((n) => !deck.builds?.[n] && deck.text![n]);
  if (!picked.length) return null;
  return (
    <div className="build-choice">
      <p>
        {list(picked)} {picked.length === 1 ? "has" : "have"} text that can come in a piece at a time:
      </p>
      <Segmented value={deck.textAs} options={TEXT_MODES} onChange={(textAs) => onChange({ textAs })} />
      <p className="hint">
        {deck.textAs === "reveals"
          ? `The top line (usually the title) stays; each bullet or paragraph after it is revealed in turn, ${BUILD_GAP} s apart. Check them in Callouts: delete or resize any that split the text wrongly.`
          : "Slides come in with all their text showing."}
      </p>
    </div>
  );
};

const BuildsPart: React.FC<{ deck: Deck; onChange: (patch: Partial<Deck>) => void }> = ({ deck, onChange }) => {
  const picked = [...deck.picked].sort((a, b) => a - b).filter((n) => deck.builds![n]);
  if (!picked.length) return null;
  const cant = picked.filter((n) => deck.builds![n].kind === "steps");
  return (
    <div className="build-choice">
      <p>
        {list(picked)} {picked.length === 1 ? "has" : "have"} builds. Bring {picked.length === 1 ? "it" : "them"} in as:
      </p>
      <Segmented value={deck.as} options={BUILD_MODES} onChange={(as) => onChange({ as })} />
      <p className="hint">{BUILD_HINTS[deck.as]}</p>
      {deck.as === "reveals" && cant.length > 0 && (
        <>
          <p>
            {list(cant)} can't be done with reveals: something disappears, or appears over what's already there. For{" "}
            {cant.length === 1 ? "that one" : "those"}:
          </p>
          <Segmented value={deck.fallback} options={BUILD_MODES.slice(1)} onChange={(fallback) => onChange({ fallback })} />
        </>
      )}
    </div>
  );
};
