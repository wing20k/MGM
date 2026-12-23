import React, { useState } from "react";
import { clipPlan } from "../../src/mgm/clipPlan.mjs";
import type { ClipProps } from "../../src/mgm/clipCard";
import { clipEnlargement } from "../../src/mgm/quality";
import { IMAGE_ACCEPT, upload } from "../api";
import { CLIP_ACCEPT, clipPatch, fitClip, takeClip } from "../clips";
import { ANIMATIONS, FileButton, Sections, Segmented, Slider, Tip } from "../controls";
import { useImageSizes } from "../Quality";
import { SlotRow } from "../SlotList";
import { type FormProps, secs } from "./common";

/** A card to look at while a clip plays: the clip, its title and picture, and which part of it. */
export const ClipForm: React.FC<FormProps & { onCrop: (i: number) => void; onError: (e: string) => void }> = ({ props, set, onCrop, onError }) => {
  const [busy, setBusy] = useState("");
  const sound = props.sound as ClipProps["sound"];
  const pictures: string[] = props.pictures ?? [];
  const sizes = useImageSizes(pictures);
  const plan = clipPlan(props);
  const work = async (what: string, run: () => Promise<void>) => {
    setBusy(what);
    onError("");
    try {
      await run();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const choose = (f: File) => work(`Reading ${f.name}…`, async () => {
    const clip = await takeClip(f);
    // Words and a picture already there stay.
    set(clipPatch(props, clip, props.title || undefined, pictures[0] ? undefined : clip.still));
  });
  const all = sound?.seconds ?? 0;
  return (
    <Sections
      stage={
        <>
          {pictures.length > 0 && (
            <>
              <label>Layout</label>
              <Segmented value={props.arrange ?? "beside"} options={[["beside", "Words beside the picture"], ["under", "Words under it"]]} onChange={(v) => set({ arrange: v })} />
            </>
          )}
          <label>Sound meter</label>
          <Segmented value={props.meter === false ? "off" : "on"} options={[["on", "Show"], ["off", "Hide"]]} onChange={(v) => set({ meter: v === "on" })} />
        </>
      }
      content={
        <>
          <label>Clip <Tip text="Its sound goes into the export. A video's sound is used, with a frame of it as the picture." /></label>
          <div className="slot-buttons">
            <FileButton label={sound ? "Change the clip…" : "Choose the clip…"} accept={CLIP_ACCEPT} onFile={(f) => void choose(f)} />
            <span className="hint">{busy || (sound ? `${sound.name || "Clip"}, ${secs(all)}` : "WAV, MP3, M4A, AIFF, FLAC, MP4 or MOV")}</span>
          </div>
          <label>Title</label>
          <input value={props.title ?? ""} placeholder="No title" onChange={(e) => set({ title: e.target.value })} />
          <label>Line under it (optional)</label>
          <input value={props.detail ?? ""} placeholder="Who it's by, or where it's from" onChange={(e) => set({ detail: e.target.value })} />
          <label>Picture (optional)</label>
          {pictures.slice(0, 1).map((src) => (
            <SlotRow key={src} src={src} enlarge={clipEnlargement(props as ClipProps, sizes[0])} size={sizes[0]} name="Picture" facts={[props.crops?.[0] && "Cropped"]} open onToggle={() => {}} first last onMove={() => {}} onRemove={() => set({ pictures: [], crops: undefined })}>
              <div className="slot-buttons">
                <button className={props.crops?.[0] ? "has" : ""} onClick={() => onCrop(0)}>{props.crops?.[0] ? "Cropped" : "Crop"}</button>
              </div>
            </SlotRow>
          ))}
          <div className="slot-buttons">
            <FileButton label={pictures.length ? "Change the picture…" : "Choose a picture…"} accept={IMAGE_ACCEPT} onFile={(f) => void work("Adding the picture…", async () => set({ pictures: [(await upload(f)).url], crops: undefined }))} />
          </div>
        </>
      }
      timing={
        <>
          {sound && (
            <>
              <Slider label="Start the clip at" value={props.soundFrom ?? 0} min={0} max={Math.max(0.1, Math.floor((all - 0.5) * 10) / 10)} step={0.1} fmt={secs} onChange={(v) => set(fitClip(props, { soundFrom: v }))} />
              <Slider label="Play" value={Math.min(props.soundFor || Infinity, all - plan.from)} min={0.5} max={Math.max(0.6, all - plan.from)} step={0.1} fmt={(v) => (v >= all - plan.from - 0.05 ? "To its end" : secs(v))} onChange={(v) => set(fitClip(props, { soundFor: v >= all - plan.from - 0.05 ? null : v }))} />
            </>
          )}
          <label>Animation</label>
          <Segmented value={props.animation ?? "inOut"} options={ANIMATIONS} onChange={(v) => set(fitClip(props, { animation: v }))} />
          {sound && Math.abs(plan.needs - props.durationInSeconds) > 0.05 && (
            <p className={`hint${plan.needs > props.durationInSeconds ? " warn" : ""}`}>
              {plan.needs > props.durationInSeconds ? `The clip needs ${secs(plan.needs)}, so its end fades out early.` : "The card stays after the clip has finished."}{" "}
              <button className="linkish" onClick={() => set({ durationInSeconds: plan.needs })}>Make it {secs(plan.needs)}</button>
            </p>
          )}
        </>
      }
    />
  );
};
