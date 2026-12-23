import { isMapSrc, mapHold } from "../../src/mgm/mapSrc";
import { EditMapButton } from "../MapEditor";
import { SlotAdd, SlotRow } from "../SlotList";
import React, { useState } from "react";
import { CaptionAll, CaptionField } from "./CaptionField";
import { picturesEnlargements } from "../../src/mgm/quality";
import { gridColumns, maxPictures, picturesLayout, picturesPlan, type PicturesProps } from "../../src/mgm/pictures";
import { useImageSizes } from "../Quality";
import { ItemMovesPicker } from "../ItemMovesPicker";
import { ANIMATIONS, Sections, Segmented, Slider, Tip } from "../controls";
import { MarkerTimes } from "../ResolveMarkers";
import { byPosition, ITEMS, moveItem, removeItem } from "../pictureLists";
import { lookFact, PictureLookControls, useMeasuredLooks } from "../PictureLook";
import { lookAt, type PictureLook } from "../../src/mgm/pictureLook";
import { type FormProps, secs, BackdropPicker, layoutMore, layoutSummary } from "./common";

/**
 * Pictures side by side, each with a caption, a crop and its place. Captions and
 * crops belong to a picture by position, so they follow it when pictures move or go.
 */
export const PicturesForm: React.FC<FormProps & { onImages: (files: File[]) => void; onDeck: (f: File) => void; onCrop: (i: number) => void }> = ({ props, set, onImages, onDeck, onCrop }) => {
  const pictures: string[] = props.pictures ?? [];
  const lists = { pictures, crops: byPosition<object>(pictures.length, props.crops), captions: byPosition<string>(pictures.length, props.captions) };
  const move = (i: number, by: number) => set(moveItem(props, ITEMS.pictures, i, by));
  const remove = (i: number) => set(removeItem(props, ITEMS.pictures, i));
  const setCaption = (i: number, v: string | null) => set({ captions: lists.captions.map((x, k) => (k === i ? v : x)) });
  const looks = byPosition<PictureLook>(pictures.length, props.looks);
  useMeasuredLooks(pictures, props.looks, (next) => set({ looks: next }));
  const setLook = (i: number, l: PictureLook) => set({ looks: looks.map((x, k) => (k === i ? l : x)) });

  // How much the export enlarges each picture, for the Low res badge.
  const sizes = useImageSizes(pictures);
  const enlarge = picturesEnlargements(props as PicturesProps, sizes);
  const { captionCut } = picturesLayout(props as PicturesProps, sizes, { width: 1920 * 0.835, height: 1080 * 0.828, u: 1 });
  const grid = props.arrange === "grid";
  const most = maxPictures(props);
  const needs = Math.ceil(picturesPlan(props as PicturesProps).needs);
  const reveal: string = props.reveal ?? "fade";
  const wipe = !["fade", "cut", "move"].includes(reveal);
  // One picture open at a time; the others fold to a line.
  const [openAt, setOpenAt] = useState(0);
  const moveOpen = (i: number, by: number) => (move(i, by), openAt === i && setOpenAt(i + by));
  return (
    <Sections
      stage={
        <>
          <label>Layout</label>
          <Segmented value={props.arrange ?? "row"} options={[["row", "Side by side"], ["grid", "Grid"]]} onChange={(v) => set({ arrange: v })} />
          <BackdropPicker props={props} set={set} />
        </>
      }
      stageMore={layoutMore({ props, set, footage: true })}
      moreSummary={layoutSummary(props, true, true)}
      content={
        <>
          <label>Title (optional)</label>
          <input value={props.title ?? ""} placeholder="No title" onChange={(e) => set({ title: e.target.value })} />
          <label>Pictures <Tip text="Up to four in a row, or nine in a grid, at one height. Each keeps its shape, unless a grid's fill their boxes. From a deck, click the slides and use Pictures from these slides." /></label>
          {grid && (
            <>
              <label>Columns</label>
              <Segmented value={String(props.columns ?? 0)} options={[["0", pictures.length ? `Auto (${gridColumns(Math.min(9, pictures.length))})` : "Auto"], ["2", "2"], ["3", "3"], ["4", "4"]]} onChange={(v) => set({ columns: Number(v) || null })} />
              <label>In their boxes <Tip text="Whole keeps each picture's shape, all at one height. Fill makes every box the same size, trimming each picture's edges to fit." /></label>
              <Segmented value={props.gridFit ?? "whole"} options={[["whole", "Whole"], ["fill", "Fill"]]} onChange={(v) => set({ gridFit: v })} />
            </>
          )}
          {pictures.length > most && <p className="hint warn">Only the first {most} show {grid ? "in a grid" : "side by side"}{grid ? "." : ". Grid shows up to nine."}</p>}
          <CaptionAll props={props} list={pictures} captions={lists.captions} onChange={(v) => set({ captions: v })} />
          {pictures.map((src, i) => (
            <SlotRow
              key={`${src}-${i}`}
              src={src}
              enlarge={enlarge[i]}
              size={sizes[i]}
              name={lists.captions[i] || `Picture ${i + 1}`}
              facts={[lists.crops[i] && "Cropped", isMapSrc(src) && "Map", lookFact(lookAt(looks, i, src), props.colour)]}
              open={openAt === i}
              onToggle={() => setOpenAt(openAt === i ? -1 : i)}
              first={i === 0}
              last={i === pictures.length - 1}
              onMove={(by) => moveOpen(i, by)}
              onRemove={() => remove(i)}
              across
            >
              <CaptionField props={props} src={src} value={lists.captions[i]} onChange={(v) => setCaption(i, v)} />
              <PictureLookControls src={src} look={lookAt(looks, i, src)} colour={props.colour} onChange={(l) => setLook(i, l)} />
              <div className="slot-buttons">
                {isMapSrc(src) ? (
                  <EditMapButton className="has" src={src} onChange={(next) => set({ pictures: pictures.map((s, k) => (k === i ? next : s)), durationInSeconds: Math.max(props.durationInSeconds, mapHold(next) + 1) })} />
                ) : (
                  <button className={lists.crops[i] ? "has" : ""} onClick={() => onCrop(i)}>{lists.crops[i] ? "Cropped" : "Crop"}</button>
                )}
              </div>
            </SlotRow>
          ))}
          {pictures.length < most ? (
            <SlotAdd
              empty={!pictures.length}
              emptyText="Drop images or a deck anywhere in the window"
              onImages={onImages}
              onDeck={onDeck}
              onMap={(src) => set({ pictures: [...pictures, src], durationInSeconds: Math.max(props.durationInSeconds, mapHold(src) + 1) })}
            />
          ) : (
            <p className="hint">{grid ? "Nine is the most a grid takes." : "Four is the most that fit side by side. Grid takes up to nine."} Remove one to add another.</p>
          )}
          {captionCut.some(Boolean) && <p className="hint warn">A caption is too long for two lines under its picture, so its end is cut off.</p>}
        </>
      }
      timing={
        <>
          <MarkerTimes type="pictures" props={props} set={set} />
          <label>Animation</label>
          <Segmented value={props.animation ?? "inOut"} options={ANIMATIONS} onChange={(v) => set({ animation: v })} />
          <label>Pictures come in</label>
          <Segmented value={props.comeIn ?? "together"} options={[["together", "All together"], ["turn", "One after another"]]} onChange={(v) => set({ comeIn: v })} />
          {props.comeIn === "turn" && (
            <Slider label="Time between pictures" value={props.between ?? 0.8} min={0} max={10} step={0.1} fmt={secs} onChange={(v) => set({ between: v })} />
          )}
          <label>How they come in</label>
          <Segmented value={wipe ? "wipe" : reveal} options={[["fade", "Fade"], ["cut", "Cut"], ["wipe", "Wipe"], ["move", "A move"]]} onChange={(v) => set({ reveal: v === "wipe" ? "up" : v })} />
          {reveal === "move" && <ItemMovesPicker value={props.itemMoves} goes={false} onChange={(v) => set({ itemMoves: v })} />}
          {wipe && (
            <>
              <label>Wipe</label>
              <Segmented value={reveal} options={[["up", "Up"], ["right", "Right"], ["down", "Down"], ["left", "Left"]]} onChange={(v) => set({ reveal: v })} />
            </>
          )}
          {reveal !== "cut" && reveal !== "move" && (
            <Slider label={wipe ? "Wipe takes" : "Fade takes"} value={props.revealSeconds ?? 0.8} min={0.2} max={3} step={0.1} fmt={secs} onChange={(v) => set({ revealSeconds: v })} />
          )}
          {needs > props.durationInSeconds && (
            <p className="hint warn">
              The pictures take about {needs}s to come in and be seen; the graphic is {props.durationInSeconds}s.{" "}
              <button className="linkish" onClick={() => set({ durationInSeconds: needs })}>Make it {needs}s</button>
            </p>
          )}
        </>
      }
    />
  );
};
