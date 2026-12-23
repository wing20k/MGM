// Sound and video clips for a clip card (23 Dec 2026): taking a dropped or chosen one's sound, and a frame of a video. The
// app's ffmpeg can't read H.264, so the page takes the frame.
import { clipPlan } from "../src/mgm/clipPlan.mjs";
import { api, type Props, upload } from "./api";
import { type ClipSound, plainName } from "./scriptFiles";

const SOUND = /\.(wav|mp3|m4a|aac|aiff?|flac)$/i;
const VIDEO = /\.(mp4|mov|m4v)$/i;
export const isVideo = (name: string) => VIDEO.test(name);
export const isClip = (name: string) => SOUND.test(name) || VIDEO.test(name);
export const CLIP_ACCEPT = ".wav,.mp3,.m4a,.aac,.aif,.aiff,.flac,.mp4,.mov,.m4v";

const until = (v: HTMLVideoElement, event: string) =>
  new Promise<void>((done, fail) => {
    const timer = setTimeout(() => fail(new Error("It took too long to open.")), 15_000);
    v.addEventListener(event, () => (clearTimeout(timer), done()), { once: true });
    v.addEventListener("error", () => (clearTimeout(timer), fail(new Error("It couldn't be opened."))), { once: true });
  });

/** A frame of the video at `src`, in uploads, and whether its picture moves (rather than one still behind the sound). */
export const stillOf = async (src: string): Promise<{ url: string; moves: boolean }> => {
  const v = document.createElement("video");
  Object.assign(v, { muted: true, preload: "auto", playsInline: true });
  const loaded = until(v, "loadeddata");
  v.src = src;
  try {
    await loaded;
    if (!v.videoWidth) throw new Error("It has no picture.");
    const draw = (w: number, h: number) => {
      const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(v, 0, 0, w, h);
      return { c, data: () => g.getImageData(0, 0, w, h).data };
    };
    const looks: Uint8ClampedArray[] = [];
    let frame: Blob | null = null;
    for (const at of [0.15, 0.5, 0.85]) {
      const there = until(v, "seeked");
      v.currentTime = v.duration * at;
      await there;
      looks.push(draw(32, 18).data());
      if (at === 0.5) frame = await new Promise((r) => draw(v.videoWidth, v.videoHeight).c.toBlob(r, "image/png"));
    }
    const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.reduce((n, x, i) => n + Math.abs(x - b[i]), 0) / a.length;
    if (!frame) throw new Error("No frame could be taken from it.");
    const { url } = await upload(new File([frame], "frame.png", { type: "image/png" }));
    return { url, moves: Math.max(apart(looks[0], looks[1]), apart(looks[1], looks[2])) > 4 };
  } finally {
    v.removeAttribute("src");
    v.load();
  }
};

export type Clip = { name: string; sound: ClipSound; still?: string; moves?: boolean };
/** A clip dropped in or chosen here. */
export const takeClip = async (file: File): Promise<Clip> => {
  const { sound } = await api<{ sound: ClipSound }>(`/api/clip?name=${encodeURIComponent(file.name)}`, undefined, file);
  if (!isVideo(file.name)) return { name: file.name, sound };
  const src = URL.createObjectURL(file);
  try {
    const { url, moves } = await stillOf(src);
    return { name: file.name, sound, still: url, moves };
  } catch {
    return { name: file.name, sound }; // the card does without
  } finally {
    URL.revokeObjectURL(src);
  }
};

/** `props` as long as its clip needs. */
export const fitClip = (props: Props, patch: Props): Props => {
  const needs = clipPlan({ ...props, ...patch }).needs;
  return needs ? { ...patch, durationInSeconds: needs } : patch;
};

/** A clip on its card, from the start of it, with its own picture if it has one. */
export const clipPatch = (props: Props, clip: Clip, title = plainName(clip.name), picture = clip.still): Props =>
  fitClip(props, { sound: { ...clip.sound, name: plainName(clip.name) }, soundFrom: 0, soundFor: null, title, ...(picture ? { pictures: [picture], crops: undefined } : {}) });
