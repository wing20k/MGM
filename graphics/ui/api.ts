// Talking to the local server, and small helpers the editor's parts share.
import { createContext, useContext } from "react";

export type Props = Record<string, any>;

export type AppFeatures = {
  resolveEnabled: boolean;
  premiereEnabled: boolean;
  teamConfigured: boolean;
  teamAvailable: boolean;
};

export const FeaturesContext = createContext<AppFeatures>({
  resolveEnabled: true,
  premiereEnabled: false,
  teamConfigured: false,
  teamAvailable: false,
});

export const useFeatures = () => useContext(FeaturesContext);

export const api = async <T,>(url: string, body?: unknown, raw?: Blob): Promise<T> => {
  const res = await fetch(url, {
    method: body !== undefined || raw ? "POST" : "GET",
    headers: raw ? { "Content-Type": "application/octet-stream" } : { "Content-Type": "application/json" },
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as T;
};

// A deck goes to the server once, however many things read it (suggestions, slide pictures,
// text, counts): after that it's read there by the name this gives back.
const deckNames = new WeakMap<File, Promise<string>>();
const sendDeck = (file: File) => {
  const sent = api<{ deck: string }>(`/api/deck?name=${encodeURIComponent(file.name)}`, undefined, file).then((r) => r.deck);
  deckNames.set(file, sent);
  sent.catch(() => deckNames.delete(file));
  return sent;
};
/** A deck that's already on the server (a recent deck), so it isn't sent again. */
export const deckIsAt = (file: File, name: string) => deckNames.set(file, Promise.resolve(name));
/** Asks a deck route about this deck: `url` may have a query already. */
export const deckApi = async <T,>(url: string, file: File): Promise<T> => {
  const ask = async (name: string) => api<T>(`${url}${url.includes("?") ? "&" : "?"}deck=${encodeURIComponent(name)}`, {});
  try {
    return await ask(await (deckNames.get(file) ?? sendDeck(file)));
  } catch (e) {
    // The server's copy went (it dropped off Recent decks meanwhile): send it again, once.
    if (!String((e as Error).message).includes("DECK_GONE")) throw e;
    return ask(await sendDeck(file));
  }
};

// `animated`: a GIF with several frames, which came in as a still of its first.
export const upload = (file: File) => api<{ url: string; animated?: boolean }>(`/api/upload?name=${encodeURIComponent(file.name)}`, undefined, file);
/** A picture for a rebuilt slide, where an SVG may come in as it is. */
export const uploadPiece = (file: File) => api<{ url: string; animated?: boolean }>(`/api/upload?name=${encodeURIComponent(file.name)}&svg=1`, undefined, file);

// What /api/config says when the page opens.
export type Config = {
  version: string;
  dev: boolean;
  notes: string[];
  recentFolders: string[];
  defaultExportFolder?: string;
  defaultFormat?: "prores" | "mp4";
  defaultSize?: "4k" | "1080";
  defaultFps?: number;
  resolveEnabled?: boolean;
  premiereEnabled?: boolean;
  teamConfigured?: boolean;
  teamAvailable?: boolean;
  supportContact?: string;
};

export const storage = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {}
  },
};

export const newId = () => Math.random().toString(36).slice(2, 9);

export const isDeck = (f: File) => /\.(pptx|ppt|key|pdf)$/i.test(f.name);
// By name too: Chrome doesn't always know a HEIC's type.
const IMAGE_NAME = /\.(png|jpe?g|webp|heic|heif|gif|tiff?|bmp)$/i;
export const isImage = (f: File) => f.type.startsWith("image/") || IMAGE_NAME.test(f.name);
/** What the Choose images… buttons offer. */
export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/tiff,image/bmp,image/heic,image/heif,.heic,.heif";
export const animatedNote = (names: string[]) =>
  `${names.join(", ")} ${names.length === 1 ? "is an animated GIF, so it" : "are animated GIFs, so they"} came in as a still of the first frame.`;

/** Text onto the clipboard, or the older way through a hidden text box if that's refused. */
export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = document.createElement("textarea");
    t.value = text;
    t.style.position = "fixed";
    t.style.opacity = "0";
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  }
};
