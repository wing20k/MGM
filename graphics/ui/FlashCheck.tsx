// The flash check for a Custom graphic: runs the code again, sealed off as in the preview, at
// every frame of the graphic but small (160 pixels across), and counts flashes over the screen
// (src/mgm/flashes.ts). Over the broadcast limit, the form says so and offers the words for the
// chatbot. Run again a moment after the code, its settings, length or look change.
import React, { useEffect, useRef, useState } from "react";
import { customArea, type CustomProps, drawInfo, FREE_REIN_LIMIT_MS, FRAME_LIMIT_MS, Runner, straightOver } from "../src/mgm/custom";
import { FLASH_LIMIT, type FlashResult, findFlashes, luminanceOf } from "../src/mgm/flashes";
import { SANDBOX_PAGE } from "../src/mgm/customSandbox";
import { FULL_AREA } from "../src/mgm/layouts";
import { colourById } from "../src/mgm/shared";
import { copyText } from "./api";

const WIDE = 160; // pixels across: plenty for areas a quarter of the screen
const WAIT_MS = 800; // after the last change, before checking

const secs = (v: number) => `${+v.toFixed(1)}s`;

/** The words to paste back to the chatbot. */
export const flashesForChatbot = (r: FlashResult) =>
  [
    `The app measured ${r.worst} flashes within one second (between ${secs(r.from)} and ${secs(r.to)}). That's over the broadcast limit of ${FLASH_LIMIT} flashes in any one second, which protects viewers with photosensitive epilepsy.`,
    "",
    "A flash here is a quarter of the screen or more getting clearly brighter and then darker again (a change of a tenth of full brightness or more).",
    "",
    `Please change it so there are never more than ${FLASH_LIMIT} in any second: fewer pulses, more time between them, or a gentler, smaller change in brightness. Keep the same settings names, and send the whole corrected code again.`,
  ].join("\n");

type Check = { state: "checking"; done: number } | { state: "done"; result: FlashResult } | null;

export const FlashCheck: React.FC<{ p: CustomProps; say: (words: string) => void }> = ({ p, say }) => {
  const code = (p.code ?? "").trim();
  const pictures = p.pictures ?? [];
  const photos = p.photos ?? [];
  const [check, setCheck] = useState<Check>(null);
  const [run, setRun] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const key = JSON.stringify([code, pictures, photos, p.codeSettings ?? {}, p.durationInSeconds, p.fps, p.colour, p.backdrop, p.freeRein, p.noCard, p.textScale, p.title]);

  // A fresh sealed-off frame for each check, a moment after the last change.
  useEffect(() => {
    setCheck(null);
    setRun(0); // stops a check that's under way
    if (!code) return;
    const timer = setTimeout(() => setRun((n) => n + 1), WAIT_MS);
    return () => clearTimeout(timer);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!run || !frame.current || !code) return;
    let live = true;
    const runner = new Runner(frame.current);
    (async () => {
      // The code's area at 1080p, and how much of the screen it is.
      const full = { width: 1920 * FULL_AREA.w, height: 1080 * FULL_AREA.h, u: 1 };
      const { drawW, drawH } = customArea(p, full);
      const share = straightOver(p) ? 1 : (drawW * drawH) / (1920 * 1080);
      const w = WIDE;
      const h = Math.max(1, Math.round((WIDE * drawH) / drawW));
      const fps = p.fps || 30;
      const duration = p.durationInSeconds;
      const info = drawInfo(p, duration, w / drawW);
      // Over footage it's measured over black, the hardest case; otherwise over the background.
      const behind = p.backdrop === "footage" ? "#000000" : colourById(p.colour).hex;
      const canvas = new OffscreenCanvas(w, h);
      const g = canvas.getContext("2d", { willReadFrequently: true })!;
      await runner.start(
        code,
        pictures.map((s) => `${p.assetBase ?? ""}${s}`),
        photos.map((s) => `${p.assetBase ?? ""}${s}`),
      );
      const frames: Float32Array[] = [];
      const count = Math.round(duration * fps);
      for (let k = 0; k < count && live; k++) {
        const bitmap = await runner.draw(k / fps, w, h, info, p.codeSettings ?? {}, p.freeRein ? FREE_REIN_LIMIT_MS : FRAME_LIMIT_MS);
        g.fillStyle = behind;
        g.fillRect(0, 0, w, h);
        g.drawImage(bitmap, 0, 0);
        bitmap.close();
        frames.push(luminanceOf(g.getImageData(0, 0, w, h).data));
        if (k % 15 === 0) setCheck({ state: "checking", done: k / count });
      }
      if (live) setCheck({ state: "done", result: findFlashes(frames, fps, share) });
    })().catch(() => live && setCheck(null)); // the preview says what's wrong with the code
    return () => {
      live = false;
      runner.close();
    };
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async (r: FlashResult) => {
    if (await copyText(flashesForChatbot(r))) say("Copied. Paste it to the chatbot, then paste its new code here.");
  };

  const result = check?.state === "done" ? check.result : null;
  return (
    <>
      {/* eslint-disable-next-line @remotion/warn-native-media-tag */}
      {run > 0 && <iframe key={run} ref={frame} title="Flash check" sandbox="allow-scripts" srcDoc={SANDBOX_PAGE} style={{ display: "none" }} />}
      {check?.state === "checking" && <p className="hint muted">Checking for flashing… {Math.round(check.done * 100)}%</p>}
      {result && result.worst > FLASH_LIMIT && (
        <div className="hint warn">
          <p>
            Flashing: {result.worst} flashes in one second ({secs(result.from)} to {secs(result.to)}), over the broadcast limit of {FLASH_LIMIT}. Flashing like this can bring on
            seizures in viewers with photosensitive epilepsy. Space it out under Times and numbers, or ask the chatbot for less.
          </p>
          <button onClick={() => copy(result)}>Copy this for the chatbot</button>
        </div>
      )}
      {result && result.worst > 1 && result.worst <= FLASH_LIMIT && (
        <p className="hint">
          Flashing: at most {result.worst} flashes in any one second, within the broadcast limit of {FLASH_LIMIT}.
        </p>
      )}
    </>
  );
};
