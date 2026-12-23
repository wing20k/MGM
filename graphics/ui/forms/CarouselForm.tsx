import { isMapSrc, mapHold } from "../../src/mgm/mapSrc";
import { EditMapButton } from "../MapEditor";
import { SlotAdd, SlotRow } from "../SlotList";
import React, { useState } from "react";
import { CaptionAll, CaptionField } from "./CaptionField";
import { carouselEnlargements } from "../../src/mgm/quality";
import { carouselPlan, type CarouselProps } from "../../src/mgm/carousel";
import { ExtrasOnSlide } from "../Extras";
import { FromPlayhead } from "../Beats";
import { MarkersButton } from "../ResolveMarkers";
import { useImageSizes } from "../Quality";
import { ANIMATIONS, Sections, Segmented, Slider, Tip } from "../controls";
import { byPosition, ITEMS, moveItem, removeItem } from "../pictureLists";
import { lookFact, PictureLookControls, useMeasuredLooks } from "../PictureLook";
import { lookAt, type PictureLook } from "../../src/mgm/pictureLook";
import { type FormProps, secs, BackdropPicker, layoutMore, layoutSummary } from "./common";

/**
 * The carousel's images, each with its caption, its own time in the centre, a crop
 * and its place. Captions, times and crops belong to an image by position, so they
 * follow it when images move or go.
 */
export const CarouselForm: React.FC<
  FormProps & { onImages: (files: File[]) => void; onDeck: (f: File) => void; onCrop: (i: number) => void }
> = ({ props, set, onImages, onDeck, onCrop }) => {
  const images: string[] = props.images ?? [];
  const lists = {
    images,
    crops: byPosition<object>(images.length, props.crops),
    captions: byPosition<string>(images.length, props.captions),
    imageTimes: byPosition<number>(images.length, props.imageTimes),
  };
  const looks = byPosition<PictureLook>(images.length, props.looks);
  useMeasuredLooks(images, props.looks, (next) => set({ looks: next }));
  const setLook = (i: number, l: PictureLook) => set({ looks: looks.map((x, k) => (k === i ? l : x)) });
  const hold: number = props.hold ?? 3;
  // Callouts belong to an image by position (`slide`), so they follow it when images move.
  const plan = carouselPlan(props as CarouselProps);
  const move = (i: number, by: number) => set(moveItem(props, ITEMS.carouselImages, i, by));
  const remove = (i: number) => set(removeItem(props, ITEMS.carouselImages, i));
  const setAt = (key: "captions" | "imageTimes", i: number, v: string | number | null) => set({ [key]: lists[key].map((x, k) => (k === i ? v : x)) });

  // How much the export enlarges each image, for the Low res badge.
  const sizes = useImageSizes(images);
  const enlarge = carouselEnlargements(props as CarouselProps, sizes);
  // Held long enough for a map to play out. It only ever gets longer.
  const fitImage = (src: string, i: number, list: (number | null)[]) => list.map((t, k) => (k === i && mapHold(src) > (t ?? hold) ? mapHold(src) : t));
  // One image open at a time; the others fold to a line.
  const [openAt, setOpenAt] = useState(0);
  const moveOpen = (i: number, by: number) => (move(i, by), openAt === i && setOpenAt(i + by));
  return (
    <Sections
      stage={<BackdropPicker props={props} set={set} />}
      stageMore={layoutMore({ props, set, footage: true })}
      moreSummary={layoutSummary(props, true, true)}
      content={
        <>
          <label>Title (optional)</label>
          <input value={props.title ?? ""} placeholder="No title" onChange={(e) => set({ title: e.target.value })} />
          <label>Style</label>
          <Segmented value={props.carousel ?? "row"} options={[["row", "Row"], ["ring", "Ring"]]} onChange={(v) => set({ carousel: v })} />
          <label>Images <Tip text="Portrait, landscape or a mix: each keeps its shape. Three to eight images work best." /></label>
          <CaptionAll props={props} list={images} captions={lists.captions} onChange={(v) => set({ captions: v })} />
          {images.map((src, i) => {
            // Its extras (callouts became extras pinned to it, 15 Nov 2026).
            const mine = (props.extras ?? []).filter((x: { slide?: number }) => x.slide === i).length;
            return (
              <SlotRow
                key={`${src}-${i}`}
                src={src}
                enlarge={enlarge[i]}
                size={sizes[i]}
                name={lists.captions[i] || `Image ${i + 1}`}
                facts={[`${plan.hold(i)}s`, mine > 0 && `${mine} extra${mine === 1 ? "" : "s"}`, lists.crops[i] && "Cropped", isMapSrc(src) && "Map", lookFact(lookAt(looks, i, src), props.colour)]}
                open={openAt === i}
                onToggle={() => setOpenAt(openAt === i ? -1 : i)}
                first={i === 0}
                last={i === images.length - 1}
                onMove={(by) => moveOpen(i, by)}
                onRemove={() => remove(i)}
              >
                <CaptionField props={props} src={src} value={lists.captions[i]} onChange={(v) => setAt("captions", i, v)} />
                <label title="How long this image stays in the centre. Leave empty to use the time under Timing.">Time (s)</label>
                <div className="with-playhead">
                  <input type="number" min={0.5} step={0.5} placeholder={String(hold)} value={lists.imageTimes[i] ?? ""} onChange={(e) => setAt("imageTimes", i, e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0))} />
                  <FromPlayhead preview="main" beat={`stop${i}`} value={lists.imageTimes[i] ?? hold} since min={0.5} onSet={(v) => setAt("imageTimes", i, v)} />
                  {plan.hold(i) > plan.ownHold(i) && <span className="muted" title="Held longer so its extras finish before it turns">held {plan.hold(i)}s</span>}
                </div>
                <PictureLookControls src={src} look={lookAt(looks, i, src)} colour={props.colour} onChange={(l) => setLook(i, l)} />
                <div className="slot-buttons">
                  <ExtrasOnSlide beat={`stop${i}`} count={mine} what="image" />
                  {isMapSrc(src) ? (
                    <EditMapButton className="has" src={src} onChange={(next) => set({ images: images.map((s, k) => (k === i ? next : s)), imageTimes: fitImage(next, i, lists.imageTimes) })} />
                  ) : (
                    <button className={lists.crops[i] ? "has" : ""} onClick={() => onCrop(i)}>{lists.crops[i] ? "Cropped" : "Crop"}</button>
                  )}
                </div>
              </SlotRow>
            );
          })}
          <SlotAdd
            empty={!images.length}
            emptyText="Drop images or a deck anywhere in the window"
            onImages={onImages}
            onDeck={onDeck}
            onMap={(src) => set({ images: [...images, src], imageTimes: fitImage(src, images.length, [...lists.imageTimes, null]) })}
          />
        </>
      }
      timing={
        <>
          <MarkersButton type="carousel" props={props} set={set} />
          <label>Animation</label>
          <Segmented value={props.animation ?? "inOut"} options={ANIMATIONS} onChange={(v) => set({ animation: v })} />
          <Slider label="Time on each image" value={hold} min={1} max={10} step={0.5} fmt={secs} onChange={(v) => set({ hold: v })} />
          <Slider label="Turn between images" value={props.turn ?? 0.8} min={0.3} max={2} step={0.1} fmt={secs} onChange={(v) => set({ turn: v })} />
          <label>After the last image</label>
          <Segmented value={props.ending ?? "last"} options={[["last", "Stop on it"], ["round", "Turn back to the first"]]} onChange={(v) => set({ ending: v })} />
          <label className="check">
            <input type="checkbox" checked={!!props.slowZoom} onChange={(e) => set({ slowZoom: e.target.checked })} /> Slow zoom on the centre image while it's held
          </label>
        </>
      }
    />
  );
};
