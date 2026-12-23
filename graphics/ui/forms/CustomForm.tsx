// Custom: describe the animation, copy the prompt into your own chatbot with any
// pictures, paste its code back and Try it. What goes wrong is shown, with the words to
// paste back to the chatbot. Nothing is sent from the app.
import React, { useEffect, useState } from "react";
import { CODE_EVENT, type CodeProblem, straightOver } from "../../src/mgm/custom";
import { colourById } from "../../src/mgm/shared";
import { copyText, IMAGE_ACCEPT, upload } from "../api";
import { ANIMATIONS, FileButton, Sections, Segmented, Tip } from "../controls";
import { ASK_FOR_SETTINGS_FREE, buildCustomPrompt, codeFrom, describePhotos, problemForChatbot } from "../customPrompt";
import { ASK_FOR_SETTINGS, CodeSettingsForm, MoveThings, useCodeSettings } from "../CustomSettings";
import { FlashCheck } from "../FlashCheck";
import { momentsIn } from "../retime";
import { PhotoSet, photoSizes } from "../PhotoSet";
import type { CustomProps } from "../../src/mgm/custom";
import type { FormProps } from "./common";

/** Where it goes, in words. */
const goesOf = (p: CustomProps) => (straightOver(p) ? "straight over footage" : p.backdrop === "footage" ? (p.freeRein ? "over footage, on a card" : "over footage") : "on the background");

/** What the prompt tells the chatbot, by name, to say which changed since it was copied. */
const promptFacts = (p: CustomProps, pictureCount: number): [string, string][] => [
  ["photo set", (p.photos ?? []).length ? "a photo set" : "no photo set"],
  ["length", `${p.durationInSeconds}s`],
  ["animation", ANIMATIONS.find(([v]) => v === (p.animation ?? "inOut"))?.[1] ?? ""],
  ["colour", colourById(p.colour).name],
  ["Goes", goesOf(p)],
  ["Style", p.freeRein ? "Free rein" : "Brand"],
  ["title", (p.title ?? "").trim() ? "a title" : "no title"],
  ["what it shows", (p.description ?? "").trim()],
  ["pictures", String(pictureCount)],
  ["what's said", p.heard && !p.heard.off ? JSON.stringify([p.heard.text, p.heard.pieces]) : ""],
];
const UNSAID = ["what it shows", "pictures", "title", "what's said"]; // changes too long to spell out

// What the prompt said when it was last copied, kept while the window is open (not saved), so
// the form can say when it's out of date. Forgotten when code comes from elsewhere (a template,
// the top bar's Clear, Undo): that code wasn't written from this prompt. Try it and Clear the code
// are this form's own, so they keep it.
// Each of a script's graphics has its own.
const copiedFacts = new Map<string, [string, string][]>();

export const CustomForm: React.FC<FormProps & { onError: (e: string) => void }> = ({ props, set, onError }) => {
  const pictures: string[] = props.pictures ?? [];
  const photos: string[] = props.photos ?? [];
  // The photo set's shapes in words, worked out when it changes, so copying stays instant.
  const [photoShapes, setPhotoShapes] = useState("");
  const photoKey = photos.join("\n");
  useEffect(() => {
    let live = true;
    setPhotoShapes("");
    if (photos.length) photoSizes(photos.map((s) => `${props.assetBase ?? ""}${s}`)).then((sizes) => live && setPhotoShapes(describePhotos(sizes)));
    return () => {
      live = false;
    };
  }, [photoKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [answer, setAnswer] = useState<string>(props.code ?? "");
  const [problem, setProblem] = useState<CodeProblem | null>(null);
  const [said, setSaid] = useState("");
  const code: string = props.code ?? "";
  const heard = (props as CustomProps).heard;
  const changed = codeFrom(answer) !== code.trim();
  const settings = useCodeSettings(code);
  const changes: Record<string, unknown> = props.codeSettings ?? {};
  // Its moments are kept with what's said, to move with the words if the cut changes.
  useEffect(() => {
    if (!heard || !code || !settings) return;
    const moments = momentsIn(settings);
    if (JSON.stringify(moments) !== JSON.stringify(heard.moments ?? [])) set({ heard: { ...heard, moments } });
  }, [settings, code, heard]); // eslint-disable-line react-hooks/exhaustive-deps
  const [moving, setMoving] = useState(false);
  const mine = props.fromScript ? `${props.fromScript.set}:${props.fromScript.cue}` : "";
  const [copied, setCopied] = useState(copiedFacts.get(mine) ?? null);
  const remember = (facts: [string, string][] | null) => {
    if (facts) copiedFacts.set(mine, facts);
    else copiedFacts.delete(mine);
    setCopied(facts);
  };
  const tried = React.useRef(false);
  const facts = promptFacts(props as CustomProps, pictures.length);
  // What's changed since the prompt was copied, as "length 6s → 10s".
  const stale = copied
    ? facts.flatMap(([name, now], i) => {
        const was = copied[i]?.[1];
        // Once there's code, its moments move with the words instead.
        if (was === now || (name === "what's said" && code)) return [];
        return [UNSAID.includes(name) ? name : name === "photo set" ? (now === "a photo set" ? "a photo set added" : "the photo set taken out") : `${name} ${was} → ${now}`];
      })
    : [];

  // The preview's drawing says when the code fails, and when it draws again.
  useEffect(() => {
    const listen = (e: Event) => setProblem((e as CustomEvent<CodeProblem | null>).detail);
    window.addEventListener(CODE_EVENT, listen);
    return () => window.removeEventListener(CODE_EVENT, listen);
  }, []);
  useEffect(() => setProblem(null), [code]);
  const lastCode = React.useRef(code);
  useEffect(() => {
    if (code !== lastCode.current && !tried.current) remember(null);
    lastCode.current = code;
    tried.current = false;
  }, [code]);
  // The box follows the code when it changes from outside the box (Clear, Undo, a template):
  // Try it takes the code from the box, so it already matches.
  useEffect(() => {
    setAnswer((a) => (codeFrom(a) === code.trim() ? a : code));
  }, [code]);

  const say = (s: string) => {
    setSaid(s);
    setTimeout(() => setSaid((d) => (d === s ? "" : d)), 4000);
  };
  // With this code: the code there now goes in as the starting point, for a change to it.
  const copyPrompt = async (withCode = false) => {
    const photoSet = photos.length ? { count: photos.length, shapes: photoShapes || "of various shapes" } : undefined;
    if (await copyText(buildCustomPrompt(props as CustomProps, pictures.length, photoSet, withCode ? code : undefined))) {
      remember(facts);
      const what = withCode ? "Prompt and code copied" : "Prompt copied";
      say(
        pictures.length
          ? `${what}. Paste it into a new chat, and attach the pictures too${photos.length ? " (not the photo set)" : ""}.`
          : `${what}. Paste it into a new chat.`,
      );
    } else say("Couldn't copy: click in the window and try again.");
  };
  const copyProblem = async () => {
    if (problem && (await copyText(problemForChatbot(problem, code)))) say("Copied. Paste it to the chatbot, then paste its new code here.");
  };
  const askForSettings = async () => {
    if (await copyText(props.freeRein ? ASK_FOR_SETTINGS_FREE : ASK_FOR_SETTINGS)) say("Copied. Paste it to the chatbot, then paste its new answer here.");
  };
  const addPicture = async (f: File) => {
    try {
      const { url } = await upload(f);
      set({ pictures: [...pictures, url] });
    } catch (e) {
      onError(String((e as Error).message ?? e));
    }
  };

  return (
    <Sections
      content={
        <>
          <p className="hint">
            Drawn animation from code your own chatbot writes, for what the other graphics and the Slide Rebuilder can't do. The code runs sealed off from the app and your Mac, and can only draw.
          </p>
          <label>
            Style <Tip text="Free rein: the chatbot paints a whole scene of its own (sky, colours, lighting, camera moves), shown as a card with rounded corners on the background, or drawn straight over footage (Goes, on the Stage card). Brand: it draws simple shapes straight on the background, in white and the brand's colours, like the other graphics." />
          </label>
          <Segmented
            value={props.freeRein ? "free" : "brand"}
            options={[
              ["free", "Free rein"],
              ["brand", "Brand"],
            ]}
            onChange={(v) => set({ freeRein: v === "free" })}
          />
          <p className="hint">
            {props.freeRein
              ? "A whole scene in the chatbot's own colours and style, on a card or straight over footage. Best for illustrated scenes and stories."
              : "Simple shapes on the background, in the brand's colours. Best for diagrams that should match the other graphics."}
          </p>
          <label>Title (optional)</label>
          <input value={props.title ?? ""} placeholder="No title" onChange={(e) => set({ title: e.target.value })} />
          <label>
            What should it show? <Tip text="Describe the animation as you'd brief a designer: what's in it, what moves and how, in what order. It goes into the prompt." />
          </label>
          <textarea
            rows={4}
            value={props.description ?? ""}
            placeholder="e.g. A simple volcano that rumbles, then erupts: lava bursts up and falls back down its sides, and the smoke drifts away."
            onChange={(e) => set({ description: e.target.value })}
          />
          {heard && (
            <div className="heard">
              <label className="check">
                <input type="checkbox" checked={!heard.off} onChange={(e) => set({ heard: { ...heard, off: e.target.checked ? undefined : true } })} /> Give the chatbot what's said, and when
                <Tip text="The script's paragraph and the transcript's words with their times go in the prompt, so it's timed to the voice. Untick it if they shouldn't go to an outside chatbot." />
              </label>
              {!heard.off && (
                <details>
                  <summary className="hint">What it's given</summary>
                  {heard.text && <p className="hint">{heard.text}</p>}
                  {heard.pieces.map((x, i) => (
                    <p key={i} className="hint piece"><span>{x.at.toFixed(1)}s</span> {x.words}</p>
                  ))}
                </details>
              )}
            </div>
          )}
          <label>
            Pictures (optional) <Tip text="Artwork for the code to use, such as the slide's drawing. Attach the same pictures in the chat, in the same order." />
          </label>
          {pictures.length > 0 && (
            <div className="custom-pictures">
              {pictures.map((src, i) => (
                <span key={`${src}-${i}`} className="custom-picture">
                  <img src={src} alt={`Picture ${i + 1}`} />
                  <span className="muted">{i + 1}</span>
                  <button title="Remove this picture" onClick={() => set({ pictures: pictures.filter((_, k) => k !== i) })}>×</button>
                </span>
              ))}
            </div>
          )}
          <div className="slot-buttons">
            <FileButton label="+ Picture…" accept={IMAGE_ACCEPT} onFile={addPicture} />
          </div>
          <PhotoSet photos={photos} onChange={(next) => set({ photos: next })} onError={onError} />

          <h3 className="sub-head">1. Give the job to your chatbot</h3>
          <p className="hint">
            The prompt also says: {props.durationInSeconds}s long, {colourById(props.colour).name}, {goesOf(props as CustomProps)}, {facts[1][1]} (change them on the Stage card and under Timing).
          </p>
          <div className="slot-buttons">
            <button className="primary" onClick={() => copyPrompt()}>{copied ? "Copy the prompt again" : "Copy the prompt"}</button>
            {code && (
              <button
                title="The prompt with the code that's here now as the starting point, so the chatbot changes it as the description says rather than starting again"
                onClick={() => copyPrompt(true)}
              >
                Copy the prompt with this code
              </button>
            )}
          </div>
          {stale.length > 0 ? (
            <p className="hint warn">Since you copied the prompt: {stale.join(", ")}. Copy it again and paste it into a new chat, so the code is written for these.</p>
          ) : (
            <p className="hint">Paste it into a new chat (Gemini, ChatGPT, Claude…){pictures.length ? ", with the pictures attached" : ""}.</p>
          )}

          <h3 className="sub-head">2. Paste its answer</h3>
          <textarea className="code" rows={10} spellCheck={false} value={answer} placeholder="Paste the chatbot's whole answer, or just its code" onChange={(e) => setAnswer(e.target.value)} />
          <div className="slot-buttons">
            <button className="primary" disabled={!answer.trim() || !changed} onClick={() => ((tried.current = true), set({ code: codeFrom(answer) }))}>
              Try it
            </button>
            {code && (
              <button
                onClick={() => {
                  setAnswer("");
                  tried.current = true;
                  set({ code: "", codeSettings: null });
                }}
              >
                Clear the code
              </button>
            )}
            {changed && code && <span className="hint">The preview plays the code you last tried.</span>}
          </div>
          {said && <p className="hint copied">{said}</p>}
          {code && problem && (
            <div className="hint warn">
              <p>
                It didn't work{problem.line ? `, on line ${problem.line}` : ""}
                {problem.at !== undefined ? ` (at ${problem.at.toFixed(1)}s)` : ""}: {problem.message}
              </p>
              <button onClick={copyProblem}>Copy this for the chatbot</button>
            </div>
          )}
          {code && !problem && <p className="hint">Playing in the preview. Scrub through it and watch the end before exporting.</p>}
          {code && !problem && <FlashCheck p={props as CustomProps} say={say} />}

          {code && (
            <>
              <h3 className="sub-head">3. Adjust it</h3>
              {settings === null ? (
                <p className="hint">Reading what the code lets you change…</p>
              ) : settings.length === 0 ? (
                <>
                  <p className="hint">
                    This code has no settings to adjust. Text size (on the Stage card) still makes all its words bigger or smaller. For more, ask the chatbot for settings and paste its new
                    answer.
                  </p>
                  <div className="slot-buttons">
                    <button onClick={askForSettings}>Ask for settings</button>
                  </div>
                </>
              ) : (
                <CodeSettingsForm
                  list={settings}
                  changes={changes}
                  duration={props.durationInSeconds}
                  onChange={(next) => set({ codeSettings: Object.keys(next).length ? next : null })}
                  onMove={() => setMoving(true)}
                />
              )}
              {props.freeRein && settings && settings.length > 0 && (
                <>
                  <p className="hint">Want to change something that isn't here? Ask the chatbot for more settings, then paste its new answer: the changes you've made are kept by name.</p>
                  <div className="slot-buttons">
                    <button onClick={askForSettings}>Ask for more settings</button>
                  </div>
                </>
              )}
            </>
          )}
          {moving && settings && (
            <MoveThings
              list={settings}
              changes={changes}
              colour={props.colour}
              overFootage={props.backdrop === "footage"}
              onChange={(next) => set({ codeSettings: Object.keys(next).length ? next : null })}
              onClose={() => setMoving(false)}
            />
          )}
        </>
      }
      timing={
        <>
          <label>Animation</label>
          <Segmented value={props.animation ?? "inOut"} options={ANIMATIONS} onChange={(v) => set({ animation: v })} />
          <p className="hint">Animation fades the whole graphic in and out; the code does the rest, timed to the graphic's length. Both go into the prompt: step 1 says when it needs copying again.</p>
        </>
      }
      stage={
        <>
          <label>
            Goes <Tip text="On the background, or over footage on a card. On Free rein, Straight over footage has no card: the drawing covers the whole frame, with the footage showing wherever it doesn't draw (a lightboard, labels on a shot)." />
          </label>
          <Segmented
            value={straightOver(props) ? "straight" : (props.backdrop ?? "brand")}
            options={
              props.freeRein
                ? [
                    ["brand", "On the background"],
                    ["footage", "Over footage, on a card"],
                    ["straight", "Straight over footage"],
                  ]
                : [
                    ["brand", "On the background"],
                    ["footage", "Over footage"],
                  ]
            }
            onChange={(v) => set(v === "straight" ? { backdrop: "footage", noCard: true } : { backdrop: v, noCard: undefined })}
          />
        </>
      }
    />
  );
};
