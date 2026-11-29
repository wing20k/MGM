// Each graphic's fields, on the Stage card and in the Content and Timing tabs. The bigger forms are in
// GraphicForms.tsx.

import React, { useState } from "react";
import type { GraphicType } from "../src/mgm/registry";
import { ExtrasOnSlide } from "./Extras";
import { fontSans, fontSerif } from "../src/mgm/shared";
import { bulletKey, type Crop, LOWER_THIRD_STYLES, lowerThirdSizes, panelImageKey, panelImageSizePct, type SidePanelProps, sidePanelBullets, sidePanelImageTimes, type SlideMove, type SlideText } from "../src/mgm/templates";
import { bulletsText, deckLevelsOf, fromBulletsText, indentLines, remadeFromWords } from "./remade";
import { RemadePictureControls } from "./RemadePicture";
import { hasMarks, markedAt, setMarks } from "../src/mgm/beats";
import { panelEnlargements, sharp, slideEnlargement } from "../src/mgm/quality";
import { FromPlayhead } from "./Beats";
import { useImageSizes } from "./Quality";
import { MarkersButton, MarkerTimes } from "./ResolveMarkers";
import { SaidLowerThirdButton } from "./SaidLowerThird";
import { ANIMATIONS, FileButton, LabelRow, Sections, Segmented, Slider, SubHead, Tip } from "./controls";
import { CalloutForm, CarouselForm, ChartForm, CustomForm, ErasForm, FlowchartForm, PicturesForm, QuoteForm, RebuiltForm, StatsForm, TableForm, TextForm, TimelineForm } from "./GraphicForms";
import type { Props } from "./api";
import { BackdropPicker, EdgeControls, layoutMore, layoutSummary } from "./forms/common";
import { isMapSrc, mapHold } from "../src/mgm/mapSrc";
import { EditMapButton } from "./MapEditor";
import { ItemMovesPicker } from "./ItemMovesPicker";
import { SlotAdd, SlotRow } from "./SlotList";
import { byPosition, ITEMS, moveItem, removeItem } from "./pictureLists";
import { lookFact, PictureLookControls, useMeasuredLooks } from "./PictureLook";
import { lookAt, type PictureLook } from "../src/mgm/pictureLook";

/** The fields for each graphic type. */
export const ContentForm: React.FC<{
  type: GraphicType;
  props: Props;
  set: (p: Props) => void;
  onPptx: (f: File) => void;
  onPptxCharts: (f: File) => void;
  onChartPicture: (f: File) => void;
  onDeck: (f: File) => void;
  onSlideFiles: (files: File[]) => void;
  onEditZoom: (slide: number) => void;
  onCrop: (slide: number) => void;
  onPptxTables: (f: File, table: number) => void;
  onError: (e: string) => void;
}> = ({ type, props, set, onPptx, onPptxCharts, onChartPicture, onDeck, onSlideFiles, onEditZoom, onCrop, onPptxTables, onError }) => {
  const pptxButton = <FileButton small label="Import from .pptx…" accept=".pptx" onFile={onPptx} />;
  const animation = (label = "Animation") => (
    <>
      <label>{label}</label>
      <Segmented value={props.animation ?? "inOut"} options={ANIMATIONS} onChange={(v) => set({ animation: v })} />
    </>
  );

  const panelCount: number = props.panelImages?.length ?? 0;
  // Long enough to see the last image: it comes in, three seconds, then out.
  const panelNeeds = panelCount ? Math.ceil(sidePanelImageTimes(props)[panelCount - 1] + 3) : 0;

  if (type === "sidePanel")
    return (
      <Sections
        content={
          <>
            <label>Heading (optional)</label>
            <input value={props.heading ?? ""} placeholder="No heading" onChange={(e) => set({ heading: e.target.value })} />
            <LabelRow label={panelCount ? "Text above the images, one line per entry" : "Bullets, one per line"}>{pptxButton}</LabelRow>
            <textarea rows={panelCount ? 4 : 7} value={props.bullets.join("\n")} placeholder={panelCount ? "No text above" : "First point\nSecond point"} onChange={(e) => set({ bullets: e.target.value.split("\n") })} />
            {panelCount === 0 && (
              <>
                <label>Bullet marker</label>
                <Segmented value={props.bulletStyle} options={[["dash", "–"], ["dot", "•"], ["diamond", "◆"], ["number", "1."], ["none", "None"]]} onChange={(v) => set({ bulletStyle: v })} />
              </>
            )}
            <PanelImages props={props} set={set} onDeck={onDeck} onImages={onSlideFiles} onCrop={onCrop} />
            {panelCount > 0 && (
              <Slider label="Image size (largest)" value={panelImageSizePct(props as SidePanelProps)} min={15} max={100} step={1} fmt={(v) => (props.imageSizePct == null ? "All the room left" : `${v}% of the height`)} onChange={(v) => set({ imageSizePct: v })} />
            )}
          </>
        }
        stage={
          <>
            <label>Side</label>
            <Segmented value={props.side} options={[["left", "Left"], ["right", "Right"]]} onChange={(v) => set({ side: v })} />
            <label>Panel</label>
            <Segmented
              value={props.backdrop === "footage" ? "footage" : "panel"}
              options={[["panel", "Coloured panel"], ["footage", "No panel (over footage)"]]}
              onChange={(v) => set(v === "footage" ? { backdrop: "footage", ...(props.textEdge ? {} : { textEdge: "shadow" }) } : { backdrop: null })}
            />
            <Slider label="Width" value={props.widthPct} min={20} max={100} step={1} fmt={(v) => (v === 100 ? "Full screen" : `${v}%`)} onChange={(v) => set({ widthPct: v })} />
          </>
        }
        stageMore={
          props.backdrop === "footage" ? (
            <>
              <p className="hint">Bullets sit straight over your video with no backing panel (ProRes 4444). For dark text on bright footage, pick White or Sand above.</p>
              <EdgeControls props={props} set={set} label="Edge" title="Round the words and heading rule, so they show up over bright or busy footage." />
            </>
          ) : null
        }
        moreSummary={props.backdrop === "footage" ? "Edge" : undefined}
        timing={
          <>
            <MarkersButton type={type} props={props} set={set} />
            {animation("Panel animation")}
            {panelCount > 0 && <SubHead>Text</SubHead>}
            {hasMarks(props.itemTimes, "bullet:") ? (
              <BulletTimes props={props} set={set} />
            ) : (
              <>
                <div className="slider-with">
                  <Slider label="First bullet after" value={props.firstDelay ?? 0.5} min={0} max={5} step={0.1} fmt={(v) => `${v.toFixed(2).replace(/0$/, "")}s`} onChange={(v) => set({ firstDelay: v })} />
                  <FromPlayhead preview="main" beat="bullet0" value={props.firstDelay ?? 0.5} onSet={(v) => set({ firstDelay: v })} />
                </div>
                <Slider label="Time between bullets" value={props.stagger} min={0.2} max={3} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={(v) => set({ stagger: v })} />
              </>
            )}
            <label>{panelCount ? "The text comes in" : "Bullets come in"}</label>
            <Segmented value={props.bulletReveal ?? "rise"} options={[["rise", "Rise"], ["move", "A move"]]} onChange={(v) => set({ bulletReveal: v })} />
            {props.bulletReveal === "move" && <ItemMovesPicker value={props.bulletMoves} goes={false} onChange={(v) => set({ bulletMoves: v })} />}
            {panelCount > 0 && (
              <>
                <SubHead>Images</SubHead>
                {panelNeeds > props.durationInSeconds && (
                  <p className="hint warn">
                    The last image comes in at {sidePanelImageTimes(props)[panelCount - 1].toFixed(1)}s; the graphic is {props.durationInSeconds}s.{" "}
                    <button className="linkish" onClick={() => set({ durationInSeconds: panelNeeds })}>Make it {panelNeeds}s</button>
                  </p>
                )}
                <Slider label="First image after" value={props.imageDelay ?? 0.3} min={0} max={10} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={(v) => set({ imageDelay: v })} />
                {panelCount > 1 && <Slider label="Default time per image" value={props.imageGap ?? 3} min={0.5} max={30} step={0.5} fmt={(v) => `${v}s`} onChange={(v) => set({ imageGap: v })} />}
                {panelCount > 1 ? (
                  <>
                    <label>Between images</label>
                    <Segmented value={props.imageTransition ?? "fade"} options={[["cut", "Cut"], ["fade", "Fade"], ["slide", "Slide across"], ["move", "A move"]]} onChange={(v) => set({ imageTransition: v })} />
                  </>
                ) : (
                  <>
                    <label>The image</label>
                    <Segmented value={props.imageTransition === "move" ? "move" : "fade"} options={[["fade", "Fades up"], ["move", "A move"]]} onChange={(v) => set({ imageTransition: v })} />
                  </>
                )}
                {props.imageTransition === "move" && <ItemMovesPicker value={props.imageMoves} goes={panelCount > 1} onChange={(v) => set({ imageMoves: v })} />}
                {hasMarks(props.itemTimes, "image:") && <button onClick={() => set({ itemTimes: setMarks(props.itemTimes, panelImageKey, [], "image:") })}>Images back to even spacing</button>}
              </>
            )}
          </>
        }
      />
    );

  if (type === "popupBox")
    return (
      <Sections
        content={
          <>
            <label>Heading (optional)</label>
            <input value={props.heading ?? ""} placeholder="No heading" onChange={(e) => set({ heading: e.target.value })} />
            {(props.heading ?? "").trim() && (
              <>
                <label>Heading position</label>
                <Segmented value={props.headingAlign ?? "center"} options={[["left", "Left"], ["center", "Centre"], ["right", "Right"]]} onChange={(v) => set({ headingAlign: v })} />
              </>
            )}
            <LabelRow label="Text">{pptxButton}</LabelRow>
            <textarea rows={3} value={props.text} placeholder="The words in the box" onChange={(e) => set({ text: e.target.value })} />
          </>
        }
        stageMore={
          <>
            <Slider label="Width" value={props.widthPct} min={30} max={100} step={1} fmt={(v) => `${v}%`} onChange={(v) => set({ widthPct: v })} />
            <Slider label="Height" value={props.heightPct} min={10} max={40} step={1} fmt={(v) => `${v}%`} onChange={(v) => set({ heightPct: v })} />
          </>
        }
        moreSummary={`${props.widthPct}% × ${props.heightPct}%`}
        timing={
          <>
            <MarkerTimes type="popupBox" props={props} set={set} />
            {animation()}
            <Slider label="Text appears after" value={props.textDelay ?? 0.45} min={0} max={5} step={0.05} fmt={(v) => `${v.toFixed(2).replace(/0$/, "")}s`} onChange={(v) => set({ textDelay: v })} />
            <Slider label="Time between lines" value={props.stagger ?? 0} min={0} max={3} step={0.1} fmt={(v) => (v === 0 ? "All together" : `${v.toFixed(1)}s`)} onChange={(v) => set({ stagger: v })} />
            <label>Lines come in</label>
            <Segmented value={props.lineReveal ?? "fade"} options={[["fade", "Fade"], ["move", "A move"]]} onChange={(v) => set({ lineReveal: v })} />
            {props.lineReveal === "move" && <ItemMovesPicker value={props.lineMoves} goes={false} onChange={(v) => set({ lineMoves: v })} />}
          </>
        }
      />
    );

  if (type === "quote") return <QuoteForm props={props} set={set} onPptx={onPptx} />;
  if (type === "stats") return <StatsForm props={props} set={set} />;
  if (type === "callout") return <CalloutForm props={props} set={set} />;
  if (type === "framed") return <TextForm props={props} set={set} onPptx={onPptx} />;
  if (type === "chart") return <ChartForm props={props} set={set} onPptxCharts={onPptxCharts} onPicture={onChartPicture} onCrop={onCrop} />;
  if (type === "table") return <TableForm props={props} set={set} onPptxTables={onPptxTables} />;
  if (type === "timeline") return <TimelineForm props={props} set={set} onPptx={onPptx} />;
  if (type === "eras") return <ErasForm props={props} set={set} onPptx={onPptx} />;
  if (type === "flowchart") return <FlowchartForm props={props} set={set} />;
  if (type === "carousel") return <CarouselForm props={props} set={set} onImages={onSlideFiles} onDeck={onDeck} onCrop={onCrop} />;
  if (type === "rebuilt") return <RebuiltForm props={props} set={set} onDeck={onDeck} onError={onError} />;
  if (type === "custom") return <CustomForm props={props} set={set} onError={onError} />;
  if (type === "pictures") return <PicturesForm props={props} set={set} onImages={onSlideFiles} onDeck={onDeck} onCrop={onCrop} />;

  if (type === "logo") {
    const bug = props.place === "corner";
    const raw = props.logos === "online" ? "secondary" : props.logos === "university" ? "primary" : (props.logos ?? "primary");
    const which = bug && raw === "both" ? "secondary" : raw;
    return (
      <Sections
        content={
          <>
            {!bug && (
              <>
                <label>Logos</label>
                <Segmented
                  value={which}
                  options={[["primary", "Primary"], ["secondary", "Secondary"], ["both", "Primary + Secondary"]]}
                  onChange={(v) => set({ logos: v })}
                />
                <label>Colours</label>
                <Segmented value={props.logoColours ?? "full"} options={[["full", "Full colour"], ["mono", "Monochrome"]]} onChange={(v) => set({ logoColours: v })} />
                <label>Web address (optional)</label>
                <input value={props.webAddress ?? ""} placeholder="None, such as example.edu" onChange={(e) => set({ webAddress: e.target.value })} />
              </>
            )}
            <p className="hint">Upload your organisation's logos in <b>Settings › Brands</b>.</p>
          </>
        }
        stage={
          <>
            <label>
              Place <Tip text="Centred: your logo on the background, as in intros and outros. Corner bug: a small semi-transparent logo in a corner over footage." />
            </label>
            <Segmented
              value={bug ? "corner" : "centre"}
              options={[["centre", "Centred"], ["corner", "Corner bug"]]}
              onChange={(v) => set(v === "corner" ? { place: "corner", logos: "secondary", bugInk: props.bugInk ?? "white", bugOpacity: props.bugOpacity ?? 0.7 } : { place: "centre" })}
            />
            {bug && (
              <>
                <label>Logo in</label>
                <Segmented value={props.bugInk ?? "white"} options={[["white", "White"], ["black", "Black"], ["full", "Full colour"]]} onChange={(v) => set({ bugInk: v })} />
              </>
            )}
          </>
        }
        stageMore={
          bug ? (
            <>
              <label>Corner</label>
              <Segmented
                value={props.corner ?? "bottomRight"}
                options={[["topLeft", "Top left"], ["topRight", "Top right"], ["bottomLeft", "Bottom left"], ["bottomRight", "Bottom right"]]}
                onChange={(v) => set({ corner: v })}
              />
              <Slider label="Size" value={props.bugWidth ?? 200} min={80} max={480} step={10} fmt={(v) => `${Math.round((v / 1920) * 100)}% of the width`} onChange={(v) => set({ bugWidth: v })} />
              <Slider label="Strength" value={props.bugOpacity ?? 0.7} min={0.2} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ bugOpacity: v })} />
              <p className="hint">
                Over footage, ProRes 4444 with alpha. To keep it up for a whole video, move the playhead past the fade in and use <b>Save still</b>: a see-through PNG you can stretch over
                the whole timeline in your editor.
              </p>
            </>
          ) : null
        }
        moreSummary={bug ? `${CORNER_NAMES[props.corner ?? "bottomRight"]} · ${Math.round(((props.bugWidth ?? 200) / 1920) * 100)}%` : undefined}
        timing={
          <>
            {animation()}
            <Slider label="Fade" value={props.fadeSeconds ?? 1} min={0.2} max={3} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={(v) => set({ fadeSeconds: v })} />
            {!bug && (props.webAddress ?? "").trim() && (
              <Slider label="Web address comes in" value={props.addressDelay ?? 0.5} min={0} max={5} step={0.1} fmt={(v) => (v === 0 ? "With the logo" : `${v.toFixed(1)}s after`)} onChange={(v) => set({ addressDelay: v })} />
            )}
          </>
        }
      />
    );
  }

  if (type === "lowerThird")
    return (
      <Sections
        content={
          <>
            <label>Name</label>
            <input value={props.name} placeholder="Name" onChange={(e) => set({ name: e.target.value })} />
            <label>Line 1</label>
            <input value={props.line1} placeholder="Job title" onChange={(e) => set({ line1: e.target.value })} />
            <label>Line 2</label>
            <input value={props.line2} placeholder="Organisation" onChange={(e) => set({ line2: e.target.value })} />
            <LowerThirdFit props={props} set={set} />
            <SaidLowerThirdButton props={props} set={set} />
          </>
        }
        stage={
          <>
            <label>Style</label>
            <select value={props.style ?? "classic"} onChange={(e) => set({ style: e.target.value })}>
              {LOWER_THIRD_STYLES.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
            <label>Side</label>
            <Segmented value={props.side ?? "left"} options={[["left", "Left"], ["right", "Right"]]} onChange={(v) => set({ side: v })} />
            <Slider label="Width" value={props.widthPct} min={30} max={LOWER_THIRD_MAX} step={1} fmt={(v) => `${v}%`} onChange={(v) => set({ widthPct: v })} />
          </>
        }
        timing={animation()}
        stageMore={null}
      />
    );

  return <FullSlideForm props={props} set={set} onDeck={onDeck} onSlideFiles={onSlideFiles} onEditZoom={onEditZoom} onCrop={onCrop} />;
};

// A corner bug's corners, as the Stage card's drawer button names them.
const CORNER_NAMES: Record<string, string> = { topLeft: "Top left", topRight: "Top right", bottomLeft: "Bottom left", bottomRight: "Bottom right" };

// The Lower third's width slider goes up to this.
const LOWER_THIRD_MAX = 80;

/**
 * A lower third's lines don't wrap, and its sizes come from an estimate that long words
 * and capitals can beat, so this measures them in the export's font: the lines too long
 * for the panel at this width (`widthPct`), if any.
 */
const lowerThirdTooLong = (p: Props, widthPct: number) => {
  const style = p.style ?? "classic";
  const { textW, nameSize, subSize } = lowerThirdSizes({ name: p.name, line1: p.line1, line2: p.line2, textScale: p.textScale, widthPct, style }, 1920);
  const ctx = document.createElement("canvas").getContext("2d")!;
  const family = style === "classic" ? fontSerif() : fontSans();
  const over = (text: string, size: number, weight: number) => {
    ctx.font = `${weight} ${size}px ${family}`;
    return ctx.measureText(text).width > textW;
  };
  return [
    ...(over(p.name, nameSize, style === "classic" ? 400 : 700) ? ["The name"] : []),
    ...(over(p.line1, subSize, style === "classic" ? 400 : 500) ? ["Line 1"] : []),
    ...(over(p.line2, subSize, style === "classic" ? 400 : 500) ? ["Line 2"] : []),
  ];
};

/** Says so when a lower third's text runs past its panel, and offers a width that fits. */
const LowerThirdFit: React.FC<{ props: Props; set: (p: Props) => void }> = ({ props, set }) => {
  const long = lowerThirdTooLong(props, props.widthPct);
  if (!long.length) return null;
  let fits: number | null = null;
  for (let w = props.widthPct + 1; w <= LOWER_THIRD_MAX && fits === null; w++) if (!lowerThirdTooLong(props, w).length) fits = w;
  return (
    <p className="hint warn">
      {long.join(" and ")} {long.length === 1 ? "runs" : "run"} past the panel.{" "}
      {fits !== null ? (
        <button className="linkish" onClick={() => set({ widthPct: fits })}>Make the panel {fits}%</button>
      ) : (
        "Shorten the text, or lower the Text size on the Stage card."
      )}
    </p>
  );
};

/**
 * A side panel's images, which swap in one spot. Each can have its own crop, caption and
 * start. Images, crops and captions move together; starts stay in place, as the times
 * belong to the moments in the video (often Resolve markers), not to a picture.
 */
const PanelImages: React.FC<{
  props: Props;
  set: (p: Props) => void;
  onDeck: (f: File) => void;
  onImages: (files: File[]) => void;
  onCrop: (i: number) => void;
}> = ({ props, set, onDeck, onImages, onCrop }) => {
  const images: string[] = props.panelImages ?? [];
  const crops = byPosition<Crop>(images.length, props.panelCrops);
  const captions = byPosition<string>(images.length, props.panelCaptions);
  const times = images.map((_, i) => markedAt(props.itemTimes, panelImageKey(i)) ?? null);
  const looks = byPosition<PictureLook>(images.length, props.panelLooks);
  useMeasuredLooks(images, props.panelLooks, (next) => set({ panelLooks: next }));
  const setLook = (i: number, l: PictureLook) => set({ panelLooks: looks.map((x, k) => (k === i ? l : x)) });
  const starts = sidePanelImageTimes(props);
  // One image open at a time; the others fold to a line.
  const [openAt, setOpenAt] = useState(0);
  const sizes = useImageSizes(images);
  const enlarge = panelEnlargements(props as SidePanelProps, sizes);
  // Times stay where they are when images move, but go with an image that's removed.
  const move = (i: number, by: number) => {
    set(moveItem(props, ITEMS.panelImages, i, by));
    if (openAt === i) setOpenAt(i + by);
  };
  const remove = (i: number) => set(removeItem(props, ITEMS.panelImages, i));
  const setTime = (i: number, v: number | null) => set({ itemTimes: setMarks(props.itemTimes, panelImageKey, times.map((t, k) => (k === i ? v : t)), "image:") });
  // Long enough for a map to play out. It only ever gets longer.
  const fitPanel = (src: string, i: number) => {
    const starts = sidePanelImageTimes({ ...props, panelImages: i < images.length ? images : [...images, src] });
    return { durationInSeconds: Math.max(props.durationInSeconds, Math.ceil(starts[i] + mapHold(src))) };
  };
  return (
    <>
      <label>Images <span className="muted">(optional)</span> <Tip text="Each image replaces the one before, in the same spot." /></label>
      {images.map((src, i) => (
        <SlotRow
          key={`${src}-${i}`}
          src={src}
          enlarge={enlarge[i] ?? null}
          size={sizes[i]}
          name={captions[i] || `Image ${i + 1}`}
          facts={[`at ${(starts[i] ?? 0).toFixed(1)}s`, crops[i] && "Cropped", isMapSrc(src) && "Map", lookFact(lookAt(looks, i, src), props.colour)]}
          open={openAt === i}
          onToggle={() => setOpenAt(openAt === i ? -1 : i)}
          first={i === 0}
          last={i === images.length - 1}
          onMove={(by) => move(i, by)}
          onRemove={() => remove(i)}
        >
          <label>Caption</label>
          <input className="inline" value={captions[i] ?? ""} placeholder="None" onChange={(e) => set({ panelCaptions: captions.map((c, k) => (k === i ? e.target.value || null : c)) })} />
          <label title="When this image comes in, in seconds from the start of the graphic. Leave empty to follow on from the image before.">Comes in at (s)</label>
          <div className="with-playhead">
            <input type="number" min={0} step={0.1} placeholder={starts[i]?.toFixed(1)} value={times[i] ?? ""} onChange={(e) => setTime(i, e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0))} />
            <FromPlayhead preview="main" beat={`itime${i}`} value={starts[i] ?? 0} onSet={(v) => setTime(i, v)} />
          </div>
          <PictureLookControls src={src} look={lookAt(looks, i, src)} colour={props.colour} onChange={(l) => setLook(i, l)} />
          <div className="slot-buttons">
            {isMapSrc(src) ? (
              <EditMapButton className="has" src={src} onChange={(next) => set({ panelImages: images.map((s, k) => (k === i ? next : s)), ...fitPanel(next, i) })} />
            ) : (
              <button className={crops[i] ? "has" : ""} onClick={() => onCrop(i)}>{crops[i] ? "Cropped" : "Crop"}</button>
            )}
          </div>
        </SlotRow>
      ))}
      <SlotAdd
        empty={!images.length}
        emptyText="Drop images anywhere in the window"
        onImages={onImages}
        onDeck={onDeck}
        onMap={(src) => set({ panelImages: [...images, src], ...fitPanel(src, images.length) })}
      />
    </>
  );
};

/** The full-screen slide's slides (each with its time, extras, slow zoom, crop and order) and settings. */
const FullSlideForm: React.FC<{
  props: Props;
  set: (p: Props) => void;
  onDeck: (f: File) => void;
  onSlideFiles: (files: File[]) => void;
  onEditZoom: (slide: number) => void;
  onCrop: (slide: number) => void;
}> = ({ props, set, onDeck, onSlideFiles, onEditZoom, onCrop }) => {
  const slides: string[] = props.slides ?? [];
  // Callouts, crops, times, zooms, focus points, box moves and captions belong to a slide by position, so they follow it when slides move.
  const n = slides.length;
  const lists = {
    slides,
    crops: byPosition<Crop>(n, props.crops),
    slideTimes: byPosition<number>(n, props.slideTimes),
    slideZooms: byPosition<string>(n, props.slideZooms),
    slideFocus: byPosition<{ x: number; y: number }>(n, props.slideFocus),
    slideMoves: byPosition<SlideMove>(n, props.slideMoves),
    captions: byPosition<string>(n, props.captions),
  };
  const { crops, slideTimes: times, slideZooms: zooms, slideMoves: moves, captions } = lists;
  const defaultTime: number = props.slideSeconds ?? 8;
  const looks = byPosition<PictureLook>(n, props.looks);
  useMeasuredLooks(slides, props.looks, (next) => set({ looks: next }));
  const setLook = (i: number, l: PictureLook) => set({ looks: looks.map((x, k) => (k === i ? l : x)) });
  // A slide remade from its words (25 Nov 2026): always chosen on its row, from the words its .pptx gave it.
  const texts = byPosition<SlideText>(n, props.slideText);
  const setText = (i: number, st: SlideText) => set({ slideText: texts.map((x, k) => (k === i ? st : x)) });
  // One slide open at a time; the others fold to a line.
  const [openAt, setOpenAt] = useState(0);
  // How much the export enlarges each slide, for the Low res badge.
  const sizes = useImageSizes(slides);
  const enlarge = slides.map((src, i) => (sizes[i] && !sharp(src) ? slideEnlargement(sizes[i]!, crops[i], zooms[i] ?? props.slowZoom, times[i] ?? defaultTime, !!captions[i]?.trim(), props.textScale, moves[i]) : null));
  const move = (i: number, by: number) => {
    set(moveItem(props, ITEMS.slides, i, by));
    if (openAt === i) setOpenAt(i + by);
  };
  const removeSlide = (i: number) => set(removeItem(props, ITEMS.slides, i));
  // A slide stays up long enough for its map to play out. It only ever gets longer.
  const fitSlide = (src: string, i: number, list: (number | null)[]) =>
    list.map((t, k) => (k === i && mapHold(src) > (t ?? defaultTime) ? mapHold(src) : t));
  const setTime = (i: number, v: string) => {
    // Kept as typed (a 0 on the way to 0.5 included); 0 or less plays at the default.
    const n = Number(v);
    set({ slideTimes: times.map((t, k) => (k === i ? (v === "" || Number.isNaN(n) ? null : Math.max(0, n)) : t)) });
  };

  return (
    <Sections
      stage={<BackdropPicker props={props} set={set} />}
      stageMore={layoutMore({ props, set, footage: true })}
      moreSummary={layoutSummary(props, true, true)}
      content={
        <>
          <label>Slides <Tip text="Import from .pptx (or Keynote or PDF) lets you pick slides. Images are added in file-name order." /></label>
          {slides.map((src, i) => {
            // Its extras (callouts became extras pinned to it, 15 Nov 2026).
            const mine = (props.extras ?? []).filter((x: { slide?: number }) => x.slide === i).length;
            const st = texts[i];
            const remade = !!st?.on;
            const words = (props.slideWords?.[i] ?? "").trim();
            const canRemake = !!words && !isMapSrc(src);
            return (
              <SlotRow
                key={`${src}-${i}`}
                src={src}
                enlarge={enlarge[i]}
                size={sizes[i]}
                name={captions[i] || `Slide ${i + 1}`}
                facts={
                  remade
                    ? [`${times[i] ?? defaultTime}s`, "Remade from its words", mine > 0 && `${mine} extra${mine === 1 ? "" : "s"}`]
                    : [`${times[i] ?? defaultTime}s`, mine > 0 && `${mine} extra${mine === 1 ? "" : "s"}`, zooms[i] && (OWN_ZOOM[zooms[i]!] ?? "Own zoom"), crops[i] && "Cropped", isMapSrc(src) && "Map", lookFact(lookAt(looks, i, src), props.colour)]
                }
                open={openAt === i}
                onToggle={() => setOpenAt(openAt === i ? -1 : i)}
                first={i === 0}
                last={i === slides.length - 1}
                onMove={(by) => move(i, by)}
                onRemove={() => removeSlide(i)}
              >
                {canRemake && (
                  <>
                    <label>
                      Shows{" "}
                      <Tip text="Remade from its words: the slide's heading and bullets, from the deck, drawn as on a side panel so they can be edited (a spelling, a shorter line), each bullet coming in at its own time. Its picture and reveals are kept for going back." />
                    </label>
                    <Segmented
                      value={remade ? "words" : "picture"}
                      options={[["picture", "The slide's picture"], ["words", "Remade from its words"]]}
                      onChange={async (v) => {
                        if (v !== "words") return setText(i, { ...st!, on: false });
                        if (st) return setText(i, { ...st, on: true });
                        // The first time: its sub-bullets' levels from its deck, while that's in Recent decks.
                        setText(i, remadeFromWords(words, props.extras ?? [], i, await deckLevelsOf(src)));
                      }}
                    />
                  </>
                )}
                {remade ? (
                  <>
                    <label>Heading</label>
                    <input value={st!.heading ?? ""} placeholder="No heading" onChange={(e) => setText(i, { ...st!, heading: e.target.value })} />
                    <label>
                      Bullets, one per line{" "}
                      <Tip text="Tab moves a line in, under the one above, as a sub-bullet (up to two levels in); Shift+Tab moves it back out. Each line comes in at its own time." />
                    </label>
                    <textarea
                      className="remade-bullets"
                      rows={Math.min(10, Math.max(4, (st!.bullets?.length ?? 0) + 1))}
                      value={bulletsText(st!)}
                      placeholder="First point"
                      onChange={(e) => setText(i, { ...st!, ...fromBulletsText(e.target.value) })}
                      onKeyDown={(e) => {
                        if (e.key !== "Tab" || e.altKey || e.metaKey || e.ctrlKey) return;
                        e.preventDefault();
                        const box = e.currentTarget;
                        const next = indentLines(box.value, box.selectionStart, box.selectionEnd, e.shiftKey);
                        setText(i, { ...st!, ...fromBulletsText(next.text) });
                        requestAnimationFrame(() => box.setSelectionRange(next.start, next.end));
                      }}
                    />
                    <RemadePictureControls src={src} st={st!} onChange={(next) => setText(i, next)} />
                    <label>Bullet marker <Tip text="The same on every remade slide." /></label>
                    <Segmented value={props.bulletStyle ?? "dash"} options={[["dash", "–"], ["dot", "•"], ["diamond", "◆"], ["number", "1."], ["none", "None"]]} onChange={(v) => set({ bulletStyle: v })} />
                    <label title="This slide's time. Leave empty to use the default.">Time (s)</label>
                    <div className="with-playhead">
                      <input type="number" min={0.5} step={0.5} placeholder={String(defaultTime)} value={times[i] ?? ""} onChange={(e) => setTime(i, e.target.value)} />
                      <FromPlayhead preview="main" beat={`slide${i}`} value={times[i] ?? defaultTime} since min={0.5} onSet={(v) => setTime(i, String(v))} />
                    </div>
                    <p className="hint">Each bullet comes in at its own time: drag it on the timeline, or use Timings from Resolve. </p>
                    <div className="slot-buttons">
                      <ExtrasOnSlide beat={`slide${i}`} count={mine} what="slide" />
                    </div>
                  </>
                ) : (
                  <>
                <label>Caption</label>
                <input className="inline" value={captions[i] ?? ""} placeholder="None" onChange={(e) => set({ captions: captions.map((c, k) => (k === i ? e.target.value || null : c)) })} />
                <label title="This slide's time. Leave empty to use the default.">Time (s)</label>
                <div className="with-playhead">
                  <input type="number" min={0.5} step={0.5} placeholder={String(defaultTime)} value={times[i] ?? ""} onChange={(e) => setTime(i, e.target.value)} />
                  <FromPlayhead preview="main" beat={`slide${i}`} value={times[i] ?? defaultTime} since min={0.5} onSet={(v) => setTime(i, String(v))} />
                </div>
                <PictureLookControls src={src} look={lookAt(looks, i, src)} colour={props.colour} onChange={(l) => setLook(i, l)} />
                <div className="slot-buttons">
                  <ExtrasOnSlide beat={`slide${i}`} count={mine} what="slide" />
                  {!isMapSrc(src) && <button className={zooms[i] ? "has" : ""} onClick={() => onEditZoom(i)} title="Its slow zoom: in or out, towards a spot, or from one box to another">Slow zoom…</button>}
                  {isMapSrc(src) ? (
                    <EditMapButton className="has" src={src} onChange={(next) => set({ slides: slides.map((s, k) => (k === i ? next : s)), slideTimes: fitSlide(next, i, times), ...(props.slideWords?.[i] ? { slideWords: props.slideWords.map((w: string | null, k: number) => (k === i ? null : w)) } : {}) })} />
                  ) : (
                    <button className={crops[i] ? "has" : ""} onClick={() => onCrop(i)}>{crops[i] ? "Cropped" : "Crop"}</button>
                  )}
                  {zooms[i] && (
                    // Its own slow zoom (set in Slow zoom…, or by a suggestion): shown, and × goes back to the others'.
                    <button
                      className="zoom-chip"
                      title="This slide has its own slow zoom (change it in Slow zoom…). Click to use the same as the other slides."
                      onClick={() => set({ slideZooms: zooms.map((z, k) => (k === i ? null : z)) })}
                    >
                      {OWN_ZOOM[zooms[i]!] ?? "Own zoom"} ×
                    </button>
                  )}
                </div>
                  </>
                )}
              </SlotRow>
            );
          })}
          <SlotAdd
            empty={!slides.length}
            emptyText="Drop slide images or a deck anywhere in the window"
            onImages={onSlideFiles}
            onDeck={onDeck}
            onMap={(src) => set({ slides: [...slides, src], slideTimes: fitSlide(src, slides.length, [...times, null]) })}
          />
        </>
      }
      timing={
        <>
          <MarkersButton type="fullSlide" props={props} set={set} />
          <label>Animation</label>
          <Segmented value={props.animation ?? "inOut"} options={ANIMATIONS} onChange={(v) => set({ animation: v })} />
          <Slider label="Default time per slide" value={props.slideSeconds ?? 8} min={1} max={30} step={0.5} fmt={(v) => `${v}s`} onChange={(v) => set({ slideSeconds: v })} />
          {slides.length > 1 ? (
            <>
              <label>Between slides</label>
              <Segmented value={props.transition ?? "fade"} options={[["cut", "Cut"], ["fade", "Fade"], ["slide", "Slide across"], ["move", "A move"]]} onChange={(v) => set({ transition: v })} />
            </>
          ) : (
            <>
              <label>The slide</label>
              <Segmented value={props.transition === "move" ? "move" : "fade"} options={[["fade", "Fades up"], ["move", "A move"]]} onChange={(v) => set({ transition: v })} />
            </>
          )}
          {props.transition === "move" && <ItemMovesPicker value={props.itemMoves} goes={slides.length > 1} onChange={(v) => set({ itemMoves: v })} />}
      <label>Slow zoom <Tip text="A gentle zoom across each slide while it's up. Change it for one slide with Slow zoom… on its row. A slide with its own zoom shows it on its row, and this doesn't change that." /></label>
      <Segmented value={props.slowZoom ?? "off"} options={SLOW_ZOOMS} onChange={(v) => set({ slowZoom: v })} />
        </>
      }
    />
  );
};

export const SLOW_ZOOMS: [string, string][] = [["off", "Off"], ["in", "Zoom in"], ["out", "Zoom out"]];
// A slide's own zoom, on its row.
const OWN_ZOOM: Record<string, string> = { off: "No zoom", in: "Zoom in", out: "Zoom out", boxes: "Start/end boxes" };

/**
 * A side panel's own bullet times (from Resolve markers): one box each, by position
 * among the bullets with words, and back to even spacing.
 */
const BulletTimes: React.FC<{ props: Props; set: (p: Props) => void }> = ({ props, set }) => {
  const bullets = sidePanelBullets(props as SidePanelProps);
  // The bullets with marker times, up to the last one: those after it follow on.
  const own = bullets.map((_, i) => markedAt(props.itemTimes, bulletKey(i)));
  const last = own.reduce<number>((n, t, i) => (t !== undefined ? i : n), -1);
  const times = own.slice(0, last + 1);
  const setAt = (i: number, v: number) => set({ itemTimes: { ...props.itemTimes, [bulletKey(i)]: { ...props.itemTimes?.[bulletKey(i)], at: v, follows: true } } });
  const extra = bullets.length - times.length;
  return (
    <>
      <label>Bullets start at</label>
      <div className="bullet-times">
        {times.map((t, i) =>
          t === undefined ? null : (
          <label key={i} className="bullet-time">
            <span className="muted">{bullets[i]}</span>
            <input
              type="number"
              min={0}
              step={0.01}
              value={t}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0) setAt(i, v);
              }}
            />
            <FromPlayhead preview="main" beat={bulletKey(i)} value={t} onSet={(v) => setAt(i, v)} />
          </label>
          ),
        )}
      </div>
      {extra > 0 && (
        <Slider label={`Then ${extra === 1 ? "the last bullet" : `the other ${extra}`} every`} value={props.stagger} min={0.2} max={3} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={(v) => set({ stagger: v })} />
      )}
      <button onClick={() => set({ itemTimes: setMarks(props.itemTimes, bulletKey, [], "bullet:") })}>Back to even spacing</button>
    </>
  );
};
