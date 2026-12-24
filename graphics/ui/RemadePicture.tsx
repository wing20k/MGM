// The pictures beside a remade slide's words (25 Nov 2026; several, 26 Nov), on its row: the slide's own, taken from
// its deck while that's in Recent decks (its biggest few, on the side they were on), each ticked on or off; or ones
// chosen from the Mac.
import React, { useEffect, useState } from "react";
import { type RemadePicture, remadePics, remadeSide, type SlideText } from "../src/mgm/templates";
import { api, upload } from "./api";
import { FileButton, Segmented } from "./controls";
import { CropEditor } from "./CropEditor";
import { isMapSrc } from "../src/mgm/mapSrc";
import { besideWords, type DeckPicture, deckOfSlide, readingOrder, slidePicturesFor, startingPictures } from "./remade";

// The pictures read from each slide's deck while the window is open, so a row opened again doesn't ask again.
const read = new Map<string, Promise<DeckPicture[]>>();
const picturesOf = (src: string) => {
  const d = deckOfSlide(src);
  if (!d) return Promise.resolve([]);
  if (!read.has(src)) {
    const p = api<{ pictures: DeckPicture[] }>(`/api/pptx-pictures?deck=${d.deck}&slide=${d.n}`, {}).then((r) => slidePicturesFor(r.pictures));
    p.catch(() => read.delete(src));
    read.set(src, p);
  }
  return read.get(src)!;
};

/** The words' pictures with `pic` ticked on or off: on, it goes where it's read on the slide among the deck's ones. */
const toggled = (on: RemadePicture[], pic: RemadePicture, options: DeckPicture[]): RemadePicture[] => {
  if (on.some((p) => p.src === pic.src)) return on.filter((p) => p.src !== pic.src);
  const order = readingOrder(options).map((o) => o.url);
  const rank = (p: RemadePicture) => {
    const k = order.indexOf(p.src);
    return k < 0 ? order.length : k;
  };
  return [...on, pic].sort((a, b) => rank(a) - rank(b));
};

export const RemadePictureControls: React.FC<{ src: string; st: SlideText; onChange: (st: SlideText) => void }> = ({ src, st, onChange }) => {
  const [options, setOptions] = useState<DeckPicture[] | null>(null);
  const [note, setNote] = useState("");
  const [cropping, setCropping] = useState<string | null>(null);
  // A PDF's picture is part of the slide's own page: there's nothing to take from its deck.
  const page = st.page;
  const fromDeck = !page && !!deckOfSlide(src);
  const unset = st.pictures === undefined && st.picture === undefined;
  useEffect(() => {
    let live = true;
    if (page) return setOptions([{ url: src, crop: page, alt: "", decoration: false, place: null }]);
    if (!fromDeck) return setOptions([]);
    picturesOf(src).then(
      (list) => {
        if (!live) return;
        setOptions(list);
        // The first time: the slide's own pictures come with its words, as on the slide.
        if (unset && list.length) onChange({ ...st, ...startingPictures(list) });
      },
      (e) => {
        if (!live) return;
        setOptions([]);
        setNote(
          String((e as Error).message).includes("DECK_GONE")
            ? "This slide's deck has dropped off Recent decks, so its pictures can't be taken from it. Open the deck again (Recent decks…) to use them, or choose a picture."
            : `Its pictures couldn't be read from the deck: ${(e as Error).message}`,
        );
      },
    );
    return () => {
      live = false;
    };
  }, [src, unset]);

  const on = remadePics(st);
  const side = remadeSide(st);
  // Always written as `pictures` and `side` (3.12's one `picture` goes).
  const put = (pictures: RemadePicture[], s: "left" | "right" = side) => onChange({ ...st, pictures, side: s, picture: undefined });
  const choose = async (f: File) => {
    try {
      const { url } = await upload(f);
      put([...on, { src: url }]);
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  // The deck's pictures, then any chosen ones, each to tick on or off.
  const deckUrls = new Set((options ?? []).map((o) => o.url));
  const tiles: { pic: RemadePicture; alt: string }[] = [
    ...readingOrder(options ?? []).map((o) => ({ pic: besideWords(o), alt: o.alt })),
    ...on.filter((p) => !deckUrls.has(p.src)).map((p) => ({ pic: p, alt: p.alt ?? "" })),
  ];
  return (
    <>
      <label>Pictures beside the words</label>
      <Segmented
        value={on.length ? side : "none"}
        options={[["left", "Left"], ["right", "Right"], ["none", "None"]]}
        onChange={(v) => {
          if (v === "none") return put([]);
          const s = v as "left" | "right";
          if (on.length) return put(on, s);
          if (options?.length) return put(startingPictures(options).pictures, s);
          onChange({ ...st, side: s });
          setNote("Choose a picture to go beside the words.");
        }}
      />
      {tiles.length > 1 && (
        <>
          <div className="remade-pics">
            {tiles.map(({ pic, alt }) => {
              const k = on.findIndex((p) => p.src === pic.src);
              return (
                <button
                  key={pic.src}
                  className={k >= 0 ? "on" : undefined}
                  title={`${alt || "One of the slide's pictures"}: click to ${k >= 0 ? "leave it out" : "put it beside the words"}`}
                  onClick={() => put(toggled(on, pic, options ?? []))}
                >
                  <img src={pic.src} alt="" />
                  {k >= 0 && on.length > 1 && <span className="remade-pic-n">{k + 1}</span>}
                </button>
              );
            })}
          </div>
          <p className="hint">Click a picture to put it in or leave it out. They're fitted together on their side, in the order they're read on the slide.</p>
        </>
      )}
      {options === null && fromDeck && <p className="hint">Reading the slide's pictures from its deck…</p>}
      {options?.length === 0 && !note && !on.length && <p className="hint">{fromDeck ? "The slide has no pictures of its own to put beside the words." : ""} Choose one to put beside them.</p>}
      {note && <p className="hint warn">{note}</p>}
      <div className="slot-buttons">
        {on.map((p, k) =>
          isMapSrc(p.src) ? null : (
            <button key={`${p.src}-${k}`} className={p.crop ? "has" : ""} title={`Choose how much of ${on.length > 1 ? `picture ${k + 1}` : "the picture"} shows`} onClick={() => setCropping(p.src)}>
              {p.crop ? "Cropped" : "Crop"}
              {on.length > 1 ? ` ${k + 1}` : ""}
            </button>
          ),
        )}
        <FileButton small label={on.length ? "Add a picture…" : "Choose a picture…"} accept="image/*" onFile={(f) => void choose(f)} />
      </div>
      {cropping !== null && on.some((p) => p.src === cropping) && (
        <CropEditor
          src={cropping}
          crop={on.find((p) => p.src === cropping)!.crop}
          what="picture"
          onChange={(crop) => put(on.map((p) => (p.src === cropping ? { ...p, crop } : p)))}
          onClose={() => setCropping(null)}
        />
      )}
    </>
  );
};
