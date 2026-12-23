import React from "react";
import { type DeckWords, pieceCaption, pieceWords, withPieceCaption } from "../deckWords";
import type { FormProps, Props } from "./common";

const FROM = { alt: "Alt text", notes: "Slide's notes" };

const Offers: React.FC<{ words: DeckWords[]; value: string; onPick: (text: string) => void }> = ({ words, value, onPick }) => (
  <div className="deck-words">
    {words.map((w) => (
      <button key={`${w.from}${w.text}`} type="button" className={w.text === value ? "on" : ""} title={w.text === value ? "Takes the caption off" : "Uses this as the caption"} onClick={() => onPick(w.text === value ? "" : w.text)}>
        <b>{FROM[w.from]}</b> {w.text}
      </button>
    ))}
  </div>
);

/** A picture's caption, with what its deck says about it to choose from. */
export const CaptionField: React.FC<{ props: Props; src: string; value: string | null; onChange: (v: string | null) => void }> = ({ props, src, value, onChange }) => {
  const words: DeckWords[] = props.deckWords?.[src] ?? [];
  return (
    <>
      <label>Caption</label>
      <input className="inline" value={value ?? ""} placeholder="None" onChange={(e) => onChange(e.target.value || null)} />
      {words.length > 0 && <Offers words={words} value={value ?? ""} onPick={(t) => onChange(t || null)} />}
    </>
  );
};

/** The first of what the deck says about each picture, for all the ones without a caption at once. */
export const CaptionAll: React.FC<{ props: Props; list: string[]; captions: (string | null)[]; onChange: (captions: (string | null)[]) => void }> = ({ props, list, captions, onChange }) => {
  const have = (from: DeckWords["from"]) => list.map((src) => ((props.deckWords?.[src] ?? []) as DeckWords[]).find((w) => w.from === from)?.text ?? null);
  const empty = list.length > 1 && captions.some((c) => !c?.trim());
  const kinds = (["alt", "notes"] as const).filter((from) => have(from).filter(Boolean).length > 1);
  if (!empty || !kinds.length) return null;
  return (
    <div className="slot-buttons">
      {kinds.map((from) => (
        <button key={from} type="button" title="Pictures that have a caption keep it" onClick={() => onChange(captions.map((c, i) => (c?.trim() ? c : have(from)[i])))}>
          {from === "alt" ? "Alt text as captions" : "Slide notes as captions"}
        </button>
      ))}
    </div>
  );
};

/** Captions for a rebuilt slide's pictures: typed, or from its deck. */
export const PieceCaptions: React.FC<FormProps> = ({ props, set }) => {
  const list = pieceWords(props);
  if (!list.length) return null;
  return (
    <>
      <label>Caption{list.length > 1 ? "s" : ""}</label>
      {list.map(({ piece, words }) => {
        const value = pieceCaption(props, piece)?.text ?? "";
        const put = (t: string) => set(withPieceCaption(props, piece.id, t));
        return (
          <div key={piece.id} className="piece-caption">
            <textarea rows={2} aria-label={`Caption for ${piece.name}`} placeholder={list.length > 1 ? `None for ${piece.name}` : "None"} value={value} onChange={(e) => put(e.target.value)} />
            {words.length > 0 && <Offers words={words} value={value} onPick={put} />}
          </div>
        );
      })}
    </>
  );
};
