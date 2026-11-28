// Custom's photo set: many interchangeable photos (a year's screen grabs, say) for the code,
// added from a folder or several files at once. Each is made small in the page before it's
// uploaded (PHOTO_SIZE on its long side, JPEG), so a folder of 4K grabs doesn't fill the
// uploads or slow the drawing. They're never attached to the chat: the prompt says how many
// there are and their shape (describePhotos).
import React, { useState } from "react";
import { upload } from "./api";
import { Tip } from "./controls";
import { MAX_PHOTOS, PHOTO_SIZE } from "./customPrompt";

const PICTURE = /\.(png|jpe?g|webp|gif|tiff?|bmp|heic|heif)$/i;

/** A photo made small, as a JPEG; the file as it is if the page can't read it (HEIC: the
 *  server turns it into a PNG). */
export const shrinkPhoto = async (f: File): Promise<File> => {
  try {
    const bitmap = await createImageBitmap(f);
    const k = Math.min(1, PHOTO_SIZE / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * k));
    const h = Math.max(1, Math.round(bitmap.height * k));
    const canvas = new OffscreenCanvas(w, h);
    const g = canvas.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.fillStyle = "#000"; // a see-through PNG would otherwise go black anyway, in JPEG
    g.fillRect(0, 0, w, h);
    g.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
    return new File([blob], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return f;
  }
};

/** Each photo's size in pixels, for the prompt. */
export const photoSizes = (urls: string[]) =>
  Promise.all(
    urls.map(
      (url) =>
        new Promise<{ width: number; height: number }>((done) => {
          const img = new Image();
          img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
          img.onerror = () => done({ width: 16, height: 9 });
          img.src = url;
        }),
    ),
  );

export const PhotoSet: React.FC<{ photos: string[]; onChange: (photos: string[]) => void; onError: (e: string) => void }> = ({ photos, onChange, onError }) => {
  const [adding, setAdding] = useState<{ done: number; of: number } | null>(null);

  const add = async (list: FileList | null) => {
    // Pictures only, in name order (2 before 10), up to the limit.
    const files = [...(list ?? [])]
      .filter((f) => PICTURE.test(f.name) && !f.name.startsWith("."))
      .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, undefined, { numeric: true }));
    const room = MAX_PHOTOS - photos.length;
    if (!files.length) return onError("There are no pictures there (PNG, JPEG, WebP, HEIC…).");
    if (room <= 0) return onError(`A photo set takes up to ${MAX_PHOTOS} photos.`);
    const take = files.slice(0, room);
    const added: string[] = [];
    setAdding({ done: 0, of: take.length });
    try {
      // A few at a time: quicker than one by one, without reading a whole folder of 4K grabs at once.
      for (let i = 0; i < take.length; i += 4) {
        const urls = await Promise.all(take.slice(i, i + 4).map(async (f) => (await upload(await shrinkPhoto(f))).url));
        added.push(...urls);
        setAdding({ done: added.length, of: take.length });
      }
      if (files.length > room) onError(`A photo set takes up to ${MAX_PHOTOS} photos: the first ${room} were added.`);
    } catch (e) {
      onError(String((e as Error).message ?? e));
    } finally {
      if (added.length) onChange([...photos, ...added]);
      setAdding(null);
    }
  };

  const picker = (folder: boolean, label: string) => (
    <label className={`filebtn${adding ? " disabled" : ""}`}>
      {label}
      <input
        type="file"
        accept="image/*,.heic,.heif"
        multiple
        hidden
        disabled={!!adding}
        {...(folder ? { webkitdirectory: "" } : {})}
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = "";
        }}
      />
    </label>
  );

  return (
    <>
      <label>
        Photo set (optional){" "}
        <Tip
          text={`Lots of photos for the code to use as a set, such as a year's screen grabs for a wall of pictures. They're not attached to the chat: the prompt tells the chatbot how many there are and their shape, and asks for code that works with any number. Made smaller as they come in (${PHOTO_SIZE} pixels on the long side), up to ${MAX_PHOTOS}.`}
        />
      </label>
      {photos.length > 0 && (
        <>
          <p className="hint">
            {photos.length} photo{photos.length === 1 ? "" : "s"}, in this order. They stay here: the prompt only says how many and their shape.
          </p>
          <div className="photo-set">
            {photos.map((src, i) => (
              <span key={`${src}-${i}`} className="photo-set-item" title={`Photo ${i + 1}`}>
                <img src={src} alt={`Photo ${i + 1}`} loading="lazy" />
                <button title="Take this photo out" onClick={() => onChange(photos.filter((_, k) => k !== i))}>
                  ×
                </button>
              </span>
            ))}
          </div>
        </>
      )}
      <div className="slot-buttons">
        {picker(true, "+ A folder…")}
        {picker(false, "+ Photos…")}
        {photos.length > 0 && !adding && <button onClick={() => onChange([])}>Remove all</button>}
        {adding && (
          <span className="hint">
            Adding {adding.done} of {adding.of}…
          </span>
        )}
      </div>
    </>
  );
};
