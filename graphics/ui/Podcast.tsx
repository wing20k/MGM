// The Podcast workspace (18 Dec 2026): an audio-only episode and its SRT transcript made into a branded video.
// Read the transcript and drag across words to make a pull quote, a guest card or a chapter; the names people give
// ("I'm Jane…") are offered for guest cards. The preview plays the episode with the video drawn over it; Export
// queues the video (and its captions, chapters and thumbnail) in the Exports list. Everything saves as you go.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cuesToWords, parseSrt } from "../src/mgm/srt.mjs";
import { fullProject, PODCAST_MOTIONS, itemReady, itemSeconds, planPodcast, type PodcastItem, type PodcastProject } from "../src/mgm/podcastPlan.mjs";
import { activeColours, darkInk, inkOf } from "../src/mgm/shared";
import { api, type Config, IMAGE_ACCEPT, newId, upload } from "./api";
import type { Item } from "./Exports";
import { Slider } from "./controls";
import { PodcastChatbot } from "./PodcastChatbot";
import { addSuggestions } from "./podcastPrompt";
import { PodcastStage, ReelStage, ShortStage } from "./PodcastStage";
import { namesSaid, quoteText, sentencesOf, shortAround, timeLabel, wordAt } from "./podcastTranscript";
import { SHORT, shortBounds, shortProps, type PodcastShortItem } from "../src/mgm/podcastShort.mjs";
import { podcastCaptions } from "../src/mgm/podcastCaptions.mjs";
import { REEL, reelProps, reelQuotes, reelSeconds, type ReelProps } from "../src/mgm/podcastReel.mjs";

type Listed = { id: string; name: string; updatedAt: string; audio: string; items: number };
type Saved = "saved" | "saving" | "unsaved" | "failed";

const KIND_LABEL: Record<PodcastItem["kind"], string> = { quote: "Quote", guest: "Guest card", chapter: "Chapter" };

/** The colour's ink as a hex, for the meter at export (as the templates work it out). */
const inkHex = (colour: string) => {
  const ink = inkOf(colour);
  return /^#[0-9a-f]{6}$/i.test(ink) ? ink : /^#[0-9a-f]{6}$/i.test(darkInk()) ? darkInk() : "#FFFFFF";
};

export const PodcastWorkspace: React.FC<{
  projectId: string | null;
  config: Config | null;
  colour: string;
  exports: Item[];
  onClose: () => void;
  onQueued: () => void;
}> = ({
  projectId,
  config,
  colour,
  exports,
  onClose,
  onQueued,
}) => {
  const [id, setId] = useState<string | null>(projectId);
  const [project, setProject] = useState<PodcastProject | null>(null);
  const [error, setError] = useState("");
  useEffect(() => setId(projectId), [projectId]);
  useEffect(() => {
    if (!id) return setProject(null);
    api<PodcastProject>(`/api/podcasts/${id}`).then(
      (p) => setProject(fullProject(p)),
      (e) => setError((e as Error).message),
    );
  }, [id]);

  const create = async () => {
    const p = fullProject({ colour, name: "" });
    const r = await api<{ id: string }>("/api/podcasts", p);
    setId(r.id);
  };

  return (
    <div className="podcast-workspace">
      <div className="podcast-top">
        <h2>Podcast video</h2>
        {id && project && (
          <input className="podcast-name" value={project.name} placeholder="Episode name" onChange={(e) => setProject({ ...project, name: e.target.value })} />
        )}
        {id && project && <button onClick={() => setId(null)}>Other episodes…</button>}
        <span className="spacer" />
        <button className="remove" title="Back to the graphics" onClick={onClose}>
          ×
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {!id && <ProjectList onOpen={setId} onNew={() => void create().catch((e) => setError(e.message))} />}
      {id && project && <Editor key={id} id={id} project={project} setProject={setProject} config={config} exports={exports} onQueued={onQueued} />}
    </div>
  );
};

const ProjectList: React.FC<{ onOpen: (id: string) => void; onNew: () => void }> = ({ onOpen, onNew }) => {
  const [list, setList] = useState<Listed[] | null>(null);
  const [can, setCan] = useState<{ ok: boolean; reason?: string }>({ ok: true });
  const load = useCallback(() => {
    api<{ projects: Listed[]; ok: boolean; reason?: string }>("/api/podcasts").then((r) => {
      setList(r.projects);
      setCan(r);
    });
  }, []);
  useEffect(load, [load]);
  const remove = async (p: Listed) => {
    if (!window.confirm(`Remove “${p.name || "Untitled episode"}” from this list? Its exported videos stay where they are.`)) return;
    await api("/api/podcasts/remove", { id: p.id });
    load();
  };
  return (
    <div className="podcast-list panel">
      <p>Turn an episode's audio and its SRT transcript into a branded video for YouTube: pull quotes when they're said, a guest card, chapter cards, and an end card with a QR code.</p>
      {!can.ok && <p className="error">{can.reason}</p>}
      <button className="primary" style={{ width: "auto" }} onClick={onNew}>
        New podcast video
      </button>
      {list?.length ? (
        <table>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td>
                  <button className="linkish" onClick={() => onOpen(p.id)}>
                    {p.name || "Untitled episode"}
                  </button>
                </td>
                <td className="hint">{p.audio}</td>
                <td className="hint">{p.items} cards</td>
                <td className="hint">{p.updatedAt ? new Date(p.updatedAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : ""}</td>
                <td>
                  <button className="remove" title="Remove from this list" onClick={() => void remove(p)}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : list ? (
        <p className="hint">No podcast videos yet.</p>
      ) : null}
    </div>
  );
};

const Editor: React.FC<{
  id: string;
  project: PodcastProject;
  setProject: (p: PodcastProject) => void;
  config: Config | null;
  exports: Item[];
  onQueued: () => void;
}> = ({
  id,
  project,
  setProject,
  config,
  exports,
  onQueued,
}) => {
  const p = project;
  const set = (patch: Partial<PodcastProject>) => setProject({ ...p, ...patch });
  const [error, setError] = useState("");

  // Saving as you go, a moment after the last change.
  const [saved, setSaved] = useState<Saved>("saved");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaved("unsaved");
    const t = setTimeout(() => {
      setSaved("saving");
      api("/api/podcasts", { ...p, id }).then(
        () => setSaved("saved"),
        () => setSaved("failed"),
      );
    }, 700);
    return () => clearTimeout(t);
  }, [p, id]);

  // The transcript.
  const words = useMemo(() => cuesToWords(p.cues), [p.cues]);
  const sentences = useMemo(() => sentencesOf(words), [words]);
  const names = useMemo(() => namesSaid(words), [words]);
  const duration = p.audio?.duration ?? (p.cues.length ? p.cues[p.cues.length - 1].end : 60);
  const plan = useMemo(() => planPodcast(p, { duration }), [p, duration]);
  const captions = useMemo(() => (p.captions && words.length ? podcastCaptions(plan, words) : null), [p.captions, plan, words]);

  // The meter's levels, once the audio is saved with the project.
  const [levels, setLevels] = useState<number[] | null>(null);
  useEffect(() => {
    setLevels(null);
    if (!p.audio?.path || saved !== "saved") return;
    let live = true;
    api<{ levels: number[] }>(`/api/podcasts/${id}/levels`).then(
      (r) => live && setLevels(r.levels),
      () => {},
    );
    return () => {
      live = false;
    };
    // Only when the audio changes (and has been saved).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.audio?.path, saved === "saved"]);

  // Playing: the clock is the page's, the audio follows it (and leads it while it plays).
  const audio = useRef<HTMLAudioElement>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const frameRef = useRef(0);
  frameRef.current = frame;
  const fps = plan.fps;
  const seek = useCallback(
    (f: number) => {
      const c = Math.max(0, Math.min(plan.total - 1, Math.round(f)));
      setFrame(c);
      const a = audio.current;
      if (a) {
        const t = (c - plan.audioStart) / fps;
        if (t >= 0 && t < (a.duration || Infinity)) a.currentTime = t;
      }
    },
    [plan.total, plan.audioStart, fps],
  );
  useEffect(() => {
    if (!playing) {
      audio.current?.pause();
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const a = audio.current;
      const f = frameRef.current;
      const t = (f - plan.audioStart) / fps;
      let next: number;
      if (a && !a.paused && !a.ended) next = plan.audioStart + a.currentTime * fps;
      else {
        next = f + ((now - last) / 1000) * fps;
        if (a && t >= 0 && t < (a.duration || 0) - 0.1 && a.paused) {
          a.currentTime = t;
          void a.play().catch(() => {});
        }
      }
      last = now;
      if (next >= plan.total - 1) {
        setFrame(plan.total - 1);
        setPlaying(false);
        return;
      }
      setFrame(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, plan.audioStart, plan.total, fps]);
  const audioTime = (frame - plan.audioStart) / fps;
  const playFrom = (audioSeconds: number) => {
    seek(plan.audioStart + audioSeconds * fps);
    setPlaying(true);
  };

  // Picking words.
  const [pick, setPick] = useState<{ a: number; b: number } | null>(null);
  const dragging = useRef(false);
  useEffect(() => {
    const up = () => (dragging.current = false);
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);
  const lo = pick ? Math.min(pick.a, pick.b) : -1;
  const hi = pick ? Math.max(pick.a, pick.b) : -1;
  const lastAttribution = [...p.items].reverse().find((i) => i.kind === "quote" && i.attribution)?.attribution ?? "";
  const guestName = p.items.find((i) => i.kind === "guest")?.name ?? "";
  const addItem = (item: Omit<PodcastItem, "id">) => {
    const made = { ...item, id: newId() } as PodcastItem;
    set({ items: [...p.items, made] });
    setPick(null);
    setOpenItem(made.id);
  };
  const addFromPick = (kind: PodcastItem["kind"]) => {
    if (!pick) return;
    const at = words[lo].at;
    if (kind === "quote") addItem({ kind, at, text: quoteText(words, lo, hi), attribution: words[lo].speaker ?? (lastAttribution || guestName) });
    if (kind === "guest") addItem({ kind, at, name: words[lo].speaker ?? names.find((n) => Math.abs(n.at - at) < 20)?.name ?? "", role: "" });
    if (kind === "chapter") addItem({ kind, at, title: "", eyebrow: `Chapter ${p.items.filter((i) => i.kind === "chapter").length + 1}` });
  };

  // Following the playhead in the transcript.
  const current = wordAt(words, audioTime);
  const [follow, setFollow] = useState(true);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!follow || !playing || current < 0) return;
    list.current?.querySelector(`[data-w="${current}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [follow, playing, Math.floor(current / 8)]); // eslint-disable-line react-hooks/exhaustive-deps

  const [openItem, setOpenItem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const items = [...p.items].sort((a, b) => a.at - b.at);
  const patchItem = (itemId: string, patch: Partial<PodcastItem>) => set({ items: p.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) });
  const removeItem = (itemId: string) => set({ items: p.items.filter((i) => i.id !== itemId) });

  // Shorts: vertical clips of a stretch of the episode, previewed in place of the video.
  const [shortOpen, setShortOpen] = useState<string | null>(null);
  // Where the videos go: the folder chosen for this episode, kept with it; until one is, the folder last used
  // anywhere, asked for afresh (the app's copy of the settings is from when it opened).
  const [lastFolder, setLastFolder] = useState(config?.recentFolders?.[0] || config?.defaultExportFolder || "");
  useEffect(() => {
    api<Config>("/api/config").then(
      (c) => setLastFolder(c.recentFolders?.[0] || c.defaultExportFolder || ""),
      () => {},
    );
  }, []);
  const folder = p.exportFolder || lastFolder;
  const setFolder = (f: string) => set({ exportFolder: f });
  const addShort = (range: { from: number; to: number }, title = "") => {
    const made: PodcastShortItem = { id: newId(), ...shortBounds(range.from, range.to, duration), title };
    set({ shorts: [...p.shorts, made] });
    setPick(null);
    openShort(made);
  };
  const shortFromQuote = (q: PodcastItem) => {
    const lo = Math.max(0, wordAt(words, q.at + 0.01));
    const hi = Math.min(words.length - 1, lo + Math.max(1, String(q.text ?? "").split(/\s+/).length - 1));
    addShort(shortAround(words, sentences, lo, hi));
  };
  const patchShort = (shortId: string, patch: Partial<PodcastShortItem>) =>
    set({ shorts: p.shorts.map((x) => (x.id === shortId ? { ...x, ...patch, ...shortBounds(patch.from ?? x.from, patch.to ?? x.to, duration) } : x)) });
  const removeShort = (shortId: string) => {
    set({ shorts: p.shorts.filter((x) => x.id !== shortId) });
    if (shortOpen === shortId) setShortOpen(null);
  };
  const short = p.shorts.find((x) => x.id === shortOpen) ?? null;
  const shortLook = useMemo(() => (short ? shortProps(p, short, words, levels) : null), [p, short, words, levels]);
  // The quote reel, previewed in place of the video (its own clock: it has no sound).
  const reelOpen = shortOpen === REEL_VIEW;
  const reelLook = useMemo(() => reelProps(p), [p]);
  const openReel = () => {
    setPlaying(false);
    setShortOpen(REEL_VIEW);
  };
  function openShort(x: PodcastShortItem) {
    setPlaying(false);
    setShortOpen(x.id);
    seek(plan.audioStart + x.from * fps);
  }
  // Playing a short stops at its end, back at its start.
  useEffect(() => {
    if (short && playing && audioTime >= short.to) {
      setPlaying(false);
      seek(plan.audioStart + short.from * fps);
    }
  }, [short, playing, audioTime]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = new Set(plan.parts.filter((x) => x.item).map((x) => x.item));

  const chooseAudio = async () => {
    setError("");
    try {
      const r = await api<{ audio: PodcastProject["audio"] }>("/api/podcasts/choose-audio", { current: p.audio?.path });
      if (r.audio) set({ audio: r.audio, name: p.name || r.audio.name.replace(/\.[a-z0-9]+$/i, "") });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const readSrt = async (file: File) => {
    setError("");
    const cues = parseSrt(await file.text());
    if (!cues.length) return setError(`${file.name} has no captions in it: is it an SRT file?`);
    set({ cues, srtName: file.name, name: p.name || file.name.replace(/\.srt$/i, "") });
  };
  const chooseArtwork = async (file: File) => {
    try {
      set({ artwork: (await upload(file)).url });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="podcast-editor">
      <section className="podcast-col podcast-left panel">
        <div className="podcast-sources">
          <div>
            <button onClick={() => void chooseAudio()}>{p.audio ? "Change audio…" : "Choose the audio…"}</button>{" "}
            <span className="hint">{p.audio ? `${p.audio.name} · ${timeLabel(p.audio.duration)}` : "mp3, wav, m4a, aiff or flac"}</span>
          </div>
          <div>
            <label className="filebtn">
              {p.cues.length ? "Change transcript…" : "Add the transcript (SRT)…"}
              <input type="file" accept=".srt" hidden onChange={(e) => e.target.files?.[0] && void readSrt(e.target.files[0])} />
            </label>{" "}
            <span className="hint">{p.cues.length ? `${p.srtName} · ${words.length} words` : ""}</span>
          </div>
        </div>
        {error && <p className="error">{error}</p>}
        {names.length > 0 && (
          <div className="podcast-names hint">
            Names said:{" "}
            {names.map((n) => (
              <span key={n.name} className="podcast-name-chip">
                <button className="linkish" title="Play from here" onClick={() => playFrom(Math.max(0, n.at - 2))}>
                  {n.name} ({timeLabel(n.at)})
                </button>{" "}
                <button className="filebtn small" title={`A guest card for ${n.name}, where they say their name`} onClick={() => addItem({ kind: "guest", at: n.at, name: n.name, role: "" })}>
                  + card
                </button>
              </span>
            ))}
          </div>
        )}
        {p.cues.length > 0 && (
          // Always there, so the transcript doesn't move while words are being picked.
          <div className={`podcast-pick${pick ? " on" : ""}`}>
            {pick ? (
              <>
                <div className="podcast-pick-words">
                  “{quoteText(words, lo, hi).slice(0, 140)}
                  {quoteText(words, lo, hi).length > 140 ? "…" : ""}” · {timeLabel(words[lo].at)}
                </div>
                <button onClick={() => addFromPick("quote")}>Add as quote</button>
                <button onClick={() => addFromPick("guest")}>Guest card here</button>
                <button onClick={() => addFromPick("chapter")}>Chapter here</button>
                <button title="A vertical short of the whole sentences around these words" onClick={() => addShort(shortAround(words, sentences, lo, hi))}>
                  Make a short
                </button>
                <button className="link" onClick={() => setPick(null)}>
                  Clear
                </button>
              </>
            ) : (
              <div className="podcast-pick-words">Drag across words to pick a quote, or where a guest card or chapter goes (shift-click to pick more). Click a time to listen.</div>
            )}
          </div>
        )}
        {p.cues.length ? (
          <>
            <div className="podcast-transcript-head hint">
              <span>{sentences.length} sentences</span>
              <label className="check">
                <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow
              </label>
            </div>
            <div className="podcast-transcript" ref={list}>
              {sentences.map((s) => (
                <p key={s.from}>
                  <button className="podcast-time linkish" onClick={() => playFrom(Math.max(0, s.at - 0.3))}>
                    {timeLabel(s.at)}
                  </button>
                  {words.slice(s.from, s.to + 1).map((w, k) => {
                    const i = s.from + k;
                    return (
                      <span
                        key={i}
                        data-w={i}
                        className={`${i >= lo && i <= hi ? "picked" : ""}${i === current ? " now" : ""}`}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          dragging.current = true;
                          setPick(e.shiftKey && pick ? { a: pick.a, b: i } : { a: i, b: i });
                        }}
                        onMouseEnter={() => dragging.current && setPick((x) => (x ? { a: x.a, b: i } : x))}
                      >
                        {w.text}{" "}
                      </span>
                    );
                  })}
                </p>
              ))}
            </div>
          </>
        ) : (
          <p className="hint">Add the episode's SRT transcript to pick quotes from it.</p>
        )}
      </section>

      <section className="podcast-col podcast-middle">
        {(p.shorts.length > 0 || reelLook.quotes.length > 0) && (
          <div className="podcast-views" role="tablist" aria-label="What the preview shows">
            <button role="tab" aria-selected={!shortOpen} className={!shortOpen ? "on" : ""} onClick={() => setShortOpen(null)}>
              Full video
            </button>
            {p.shorts.map((x, k) => (
              <button key={x.id} role="tab" aria-selected={short?.id === x.id} className={short?.id === x.id ? "on" : ""} title={x.title || undefined} onClick={() => openShort(x)}>
                Short {p.shorts.length > 1 ? k + 1 : ""} · {timeLabel(x.from)}
              </button>
            ))}
            {reelLook.quotes.length > 0 && (
              <button role="tab" aria-selected={reelOpen} className={reelOpen ? "on" : ""} onClick={openReel}>
                Quote reel
              </button>
            )}
          </div>
        )}
        {reelOpen ? (
          <ReelStage props={reelLook} />
        ) : short && shortLook ? (
          <div className="podcast-short-view">
            <ShortStage props={shortLook} frame={Math.floor((audioTime - short.from) * fps)} />
            <div className="hint">
              Short: {timeLabel(short.from)} to {timeLabel(short.to)} ({Math.round(short.to - short.from)} s).{" "}
              <button className="linkish" onClick={() => setShortOpen(null)}>
                Back to the video
              </button>
            </div>
          </div>
        ) : (
          <PodcastStage plan={plan} frame={Math.floor(frame)} levels={levels} colour={p.colour} meter={p.meter !== "off"} captions={captions} textScale={p.textScale} />
        )}
        {p.audio && <audio ref={audio} src={`/api/podcasts/${id}/audio?v=${encodeURIComponent(p.audio.path)}`} preload="auto" />}
        {!reelOpen && (
        <div className="podcast-transport">
          <button
            onClick={() => {
              if (!playing && short && (audioTime < short.from || audioTime >= short.to - 0.05)) seek(plan.audioStart + short.from * fps);
              setPlaying(!playing);
            }}
          >
            {playing ? "Pause" : "Play"}
          </button>
          <span className="podcast-clock">
            {timeLabel(frame / fps)} / {timeLabel(plan.total / fps)}
          </span>
          <input type="range" min={0} max={plan.total - 1} value={Math.floor(frame)} onChange={(e) => seek(Number(e.target.value))} />
        </div>
        )}
        {!reelOpen && <Strip plan={plan} frame={frame} onSeek={seek} items={p.items} onOpen={setOpenItem} />}
        {!p.audio && <p className="hint">Choose the episode's audio to hear it here; until then the preview runs for the transcript's length.</p>}
        {plan.warnings.length > 0 && (
          <ul className="podcast-warnings">
            {plan.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        <div className="podcast-settings">
          <Look p={p} set={set} onArtwork={chooseArtwork} />
          <Titles p={p} set={set} />
          <ExportBox id={id} p={p} folder={folder} setFolder={setFolder} saved={saved} exports={exports} onQueued={onQueued} />
        </div>
      </section>

      <section className="podcast-col podcast-right panel">
        <div className="podcast-cards-head">
          <h3>Cards</h3>
          {words.length > 0 && (
            <button className="filebtn small" title="Your own chatbot suggests quotes, chapters and guest cards from the transcript" onClick={() => setAsking(true)}>
              Suggest with a chatbot…
            </button>
          )}
        </div>
        {!items.length && <p className="hint">Pick words in the transcript to add quotes, a guest card and chapters, or ask a chatbot to suggest them.</p>}
        {items.map((it) => (
          <ItemCard
            key={it.id}
            item={it}
            open={openItem === it.id}
            shown={shown.has(it.id)}
            onToggle={() => {
              if (openItem === it.id) return setOpenItem(null);
              setOpenItem(it.id);
              // The preview goes to the card, a second in (once it's come in), or to where it's said if it has no room.
              const part = plan.parts.find((x) => x.item === it.id);
              setShortOpen(null);
              setPlaying(false);
              seek(part ? part.start + Math.min(fps, Math.floor(part.frames / 2)) : plan.audioStart + it.at * fps);
            }}
            onPatch={(patch) => patchItem(it.id, patch)}
            onRemove={() => removeItem(it.id)}
            onPlay={() => playFrom(Math.max(0, it.at - 1))}
            onShort={it.kind === "quote" ? () => shortFromQuote(it) : undefined}
          />
        ))}
        <Shorts
          p={p}
          open={shortOpen}
          onOpen={(x) => (shortOpen === x.id ? setShortOpen(null) : openShort(x))}
          onPatch={patchShort}
          onRemove={removeShort}
        />
        <Reel p={p} set={set} look={reelLook} open={reelOpen} onOpen={() => (reelOpen ? setShortOpen(null) : openReel())} />
      </section>
      {asking && (
        <PodcastChatbot
          p={p}
          words={words}
          sentences={sentences}
          names={names.map((n) => n.name)}
          onAdd={(picked) => set({ items: addSuggestions(p.items, picked, newId) })}
          onPlay={(t) => playFrom(t)}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
};

/** The video's length as a strip, with each card where it shows: click to go there. */
const Strip: React.FC<{ plan: ReturnType<typeof planPodcast>; frame: number; items: PodcastItem[]; onSeek: (f: number) => void; onOpen: (id: string) => void }> = ({ plan, frame, items, onSeek, onOpen }) => {
  const pct = (f: number) => `${(f / plan.total) * 100}%`;
  return (
    <div
      className="podcast-strip"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        onSeek(((e.clientX - r.left) / r.width) * plan.total);
      }}
    >
      <div className="seg intro" style={{ left: 0, width: pct(plan.introFrames) }} title="Intro" />
      <div className="seg end" style={{ left: pct(plan.endStart), width: pct(plan.total - plan.endStart) }} title="End card" />
      {plan.parts
        .filter((x) => x.item)
        .map((x) => (
          <div
            key={x.key}
            className={`seg ${x.role}`}
            style={{ left: pct(x.start), width: pct(x.frames) }}
            title={`${KIND_LABEL[x.role as PodcastItem["kind"]]}: ${(() => {
              const it = items.find((i) => i.id === x.item);
              return it?.text ?? it?.name ?? it?.title ?? "";
            })()}`}
            onClick={(e) => {
              e.stopPropagation();
              onSeek(x.start);
              onOpen(x.item!);
            }}
          />
        ))}
      <div className="playhead" style={{ left: pct(frame) }} />
    </div>
  );
};

const ItemCard: React.FC<{
  item: PodcastItem;
  open: boolean;
  shown: boolean;
  onToggle: () => void;
  onPatch: (patch: Partial<PodcastItem>) => void;
  onRemove: () => void;
  onPlay: () => void;
  onShort?: () => void;
}> = ({ item, open, shown, onToggle, onPatch, onRemove, onPlay, onShort }) => {
  const summary = item.kind === "quote" ? item.text : item.kind === "guest" ? `${item.name}${item.role ? `, ${item.role}` : ""}` : item.title;
  return (
    <div className={`podcast-item ${item.kind}${shown ? "" : " not-shown"}`}>
      <div className="podcast-item-head">
        <button className="linkish" onClick={onToggle} title={open ? "Close" : "Edit it, and show it in the preview"}>
          <strong>{KIND_LABEL[item.kind]}</strong> · {timeLabel(item.at, true)} · {String(summary || "(empty)").slice(0, 60)}
        </button>
        <button className="remove" title="Remove this card" onClick={onRemove}>
          ×
        </button>
      </div>
      {!itemReady(item) && <div className="hint warn">{item.kind === "guest" ? "Type the guest's name." : item.kind === "chapter" ? "Type the chapter's title." : "Type the quote."}</div>}
      {open && (
        <div className="podcast-item-body">
          {item.kind === "quote" && (
            <>
              <textarea rows={4} value={item.text ?? ""} onChange={(e) => onPatch({ text: e.target.value })} />
              <input placeholder="Who said it" value={item.attribution ?? ""} onChange={(e) => onPatch({ attribution: e.target.value })} />
              <input placeholder="Their role (optional)" value={item.role ?? ""} onChange={(e) => onPatch({ role: e.target.value })} />
            </>
          )}
          {item.kind === "guest" && (
            <>
              <input placeholder="Name" value={item.name ?? ""} onChange={(e) => onPatch({ name: e.target.value })} />
              <input placeholder="Role or organisation" value={item.role ?? ""} onChange={(e) => onPatch({ role: e.target.value })} />
            </>
          )}
          {item.kind === "chapter" && (
            <>
              <input placeholder="Chapter title" value={item.title ?? ""} onChange={(e) => onPatch({ title: e.target.value })} />
              <input placeholder="Small line above (optional)" value={item.eyebrow ?? ""} onChange={(e) => onPatch({ eyebrow: e.target.value })} />
            </>
          )}
          <div className="podcast-item-times">
            <button className="filebtn small" title="Half a second earlier" onClick={() => onPatch({ at: Math.max(0, Math.round((item.at - 0.5) * 10) / 10) })}>
              −0.5 s
            </button>
            <button className="filebtn small" title="Half a second later" onClick={() => onPatch({ at: Math.round((item.at + 0.5) * 10) / 10 })}>
              +0.5 s
            </button>
            <button className="filebtn small" onClick={onPlay}>
              Play
            </button>
            {onShort && (
              <button className="filebtn small" title="A vertical short of the whole sentences around this quote" onClick={onShort}>
                Make a short
              </button>
            )}
            <Slider label="Shown for" value={itemSeconds(item)} min={3} max={20} step={0.5} fmt={(v) => `${v} s`} onChange={(v) => onPatch({ seconds: v })} />
          </div>
        </div>
      )}
    </div>
  );
};

/** The project's shorts: each a stretch of the episode made into a vertical video, with its own Export. */
const Shorts: React.FC<{
  p: PodcastProject;
  open: string | null;
  onOpen: (x: PodcastShortItem) => void;
  onPatch: (shortId: string, patch: Partial<PodcastShortItem>) => void;
  onRemove: (shortId: string) => void;
}> = ({ p, open, onOpen, onPatch, onRemove }) => {
  const nudge = (x: PodcastShortItem, end: "from" | "to", by: number) => onPatch(x.id, { [end]: Math.round((x[end] + by) * 10) / 10 });
  return (
    <details className="podcast-shorts" open>
      <summary>Shorts ({p.shorts.length})</summary>
      {!p.shorts.length && (
        <p className="hint">
          Vertical videos ({SHORT.width} × {SHORT.height}) for YouTube Shorts, Reels and TikTok, with the words on them: pick words in the transcript, or open a quote, and choose
          Make a short.
        </p>
      )}
      {p.shorts.map((x) => (
        <div key={x.id} className={`podcast-short${open === x.id ? " on" : ""}`}>
          <div className="podcast-item-head">
            <button className="linkish" onClick={() => onOpen(x)} title={open === x.id ? "Back to the video" : "Preview it"}>
              <strong>Short</strong> · {timeLabel(x.from)}–{timeLabel(x.to)} · {Math.round(x.to - x.from)} s
            </button>
            <button className="remove" title="Remove this short (an exported video is kept)" onClick={() => onRemove(x.id)}>
              ×
            </button>
          </div>
          <input placeholder="Title on the short (optional)" value={x.title ?? ""} onChange={(e) => onPatch(x.id, { title: e.target.value })} />
          <div className="podcast-item-times">
            <span className="hint">Start</span>
            <button className="filebtn small" title="Start a second earlier" onClick={() => nudge(x, "from", -1)}>
              −1 s
            </button>
            <button className="filebtn small" title="Start a second later" onClick={() => nudge(x, "from", 1)}>
              +1 s
            </button>
            <span className="hint">End</span>
            <button className="filebtn small" title="End a second earlier" onClick={() => nudge(x, "to", -1)}>
              −1 s
            </button>
            <button className="filebtn small" title="End a second later" onClick={() => nudge(x, "to", 1)}>
              +1 s
            </button>
          </div>
        </div>
      ))}
      {p.shorts.length > 0 && <p className="hint">Exported with the video, under Export: untick any you don't want this time.</p>}
    </details>
  );
};

const REEL_VIEW = "reel"; // in place of a short's id: the preview shows the quote reel

/** The quote reel: for screens with no sound, the quotes alone, large and held long, then the end card, looping. */
const Reel: React.FC<{ p: PodcastProject; set: (patch: Partial<PodcastProject>) => void; look: ReelProps; open: boolean; onOpen: () => void }> = ({ p, set, look, open, onOpen }) => {
  const quotes = p.items.filter((i) => i.kind === "quote" && itemReady(i)).sort((a, b) => a.at - b.at);
  const skip = new Set(p.reel.skip);
  const tick = (qid: string, on: boolean) => set({ reel: { ...p.reel, skip: on ? p.reel.skip.filter((x) => x !== qid) : [...p.reel.skip, qid] } });
  return (
    <details className="podcast-shorts" open>
      <summary>Quote reel{look.quotes.length ? ` (${Math.round(look.durationInSeconds)} s)` : ""}</summary>
      <p className="hint">For screens with no sound: the quotes alone, large and held long, then the end card, round and round.</p>
      {!quotes.length ? (
        <p className="hint">Add quotes to the cards to make one.</p>
      ) : (
        <>
          <button className="linkish" onClick={onOpen}>
            {open ? "Back to the video" : "Preview the reel"}
          </button>
          <Slider label="Each quote at least" value={p.reel.hold} min={REEL.min} max={REEL.max} step={1} fmt={(v) => `${v} s`} onChange={(v) => set({ reel: { ...p.reel, hold: v } })} />
          {quotes.map((q) => (
            <label key={q.id} className="check podcast-reel-quote" title={q.text}>
              <input type="checkbox" checked={!skip.has(q.id)} onChange={(e) => tick(q.id, e.target.checked)} /> {String(q.text).slice(0, 60)}
              {String(q.text).length > 60 ? "…" : ""} <span className="hint">({reelSeconds(String(q.text), p.reel.hold)} s)</span>
            </label>
          ))}
          <p className="hint">Longer quotes stay longer. Exported with the video, under Export.</p>
        </>
      )}
    </details>
  );
};

const Look: React.FC<{ p: PodcastProject; set: (patch: Partial<PodcastProject>) => void; onArtwork: (f: File) => void }> = ({ p, set, onArtwork }) => (
  <details className="podcast-look" open>
    <summary>Look</summary>
    <div className="podcast-colours" role="radiogroup" aria-label="Colour">
      {activeColours().map((c) => (
        <button key={c.id} role="radio" aria-checked={p.colour === c.id} title={c.name} className={p.colour === c.id ? "on" : ""} style={{ background: c.hex }} onClick={() => set({ colour: c.id })} />
      ))}
    </div>
    <select value={p.backgroundStyle} onChange={(e) => set({ backgroundStyle: e.target.value })}>
      <option value="gradient">Subtle gradient</option>
      <option value="solid">Solid colour</option>
    </select>
    <label className="podcast-field" title="Loops without a seam behind the cards">
      <span>Background motion</span>
      <select value={p.motion} onChange={(e) => set({ motion: e.target.value })}>
        {PODCAST_MOTIONS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
    </label>
    <Slider label="Text size" value={p.textScale} min={0.8} max={1.6} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ textScale: v })} />
    <label className="podcast-field" title="Captions: what's said, a line or two at a time (not while a quote or guest card shows). The .srt beside the video is for YouTube's own captions.">
      <span>Along the bottom</span>
      <select
        value={p.meter !== "off" ? (p.captions ? "both" : "meter") : p.captions ? "captions" : "none"}
        onChange={(e) => {
          const v = e.target.value;
          set({ meter: v === "meter" || v === "both" ? "bars" : "off", captions: v === "captions" || v === "both" });
        }}
      >
        <option value="meter">Audio meter</option>
        <option value="captions">Captions</option>
        <option value="both">Captions and audio meter</option>
        <option value="none">Nothing</option>
      </select>
    </label>
    <div className="podcast-artwork">
      {p.artwork ? <img src={p.artwork} alt="" /> : <span className="hint">No picture: the brand's logo is used.</span>}
      <label className="filebtn small">
        {p.artwork ? "Change picture…" : "Episode picture…"}
        <input type="file" accept={IMAGE_ACCEPT} hidden onChange={(e) => e.target.files?.[0] && onArtwork(e.target.files[0])} />
      </label>
      {p.artwork && (
        <button className="link" onClick={() => set({ artwork: "" })}>
          Remove
        </button>
      )}
    </div>
  </details>
);

const Titles: React.FC<{ p: PodcastProject; set: (patch: Partial<PodcastProject>) => void }> = ({ p, set }) => (
  <details className="podcast-look" open>
    <summary>Intro and end card</summary>
    <input placeholder="Title under the picture (the episode name if empty)" value={p.intro.title} onChange={(e) => set({ intro: { ...p.intro, title: e.target.value } })} />
    <Slider label="Intro" value={p.intro.seconds} min={3} max={12} step={0.5} fmt={(v) => `${v} s`} onChange={(v) => set({ intro: { ...p.intro, seconds: v } })} />
    <h4>End card</h4>
    <input placeholder="What to do next, e.g. Book a careers appointment" value={p.end.headline} onChange={(e) => set({ end: { ...p.end, headline: e.target.value } })} />
    <input placeholder="Web address" value={p.end.url} onChange={(e) => set({ end: { ...p.end, url: e.target.value } })} />
    <label className="check">
      <input type="checkbox" checked={p.end.qr} onChange={(e) => set({ end: { ...p.end, qr: e.target.checked } })} /> QR code for the address
    </label>
    <Slider label="End card" value={p.end.seconds} min={5} max={30} step={1} fmt={(v) => `${v} s`} onChange={(v) => set({ end: { ...p.end, seconds: v } })} />
  </details>
);

const ACTIVE = ["queued", "rendering", "copying", "adding"];

/** Export: where to, what (the video and each short, ticked), and how this episode's exports are getting on. */
const ExportBox: React.FC<{
  id: string;
  p: PodcastProject;
  folder: string;
  setFolder: (f: string) => void;
  saved: Saved;
  exports: Item[];
  onQueued: () => void;
}> = ({ id, p, folder, setFolder, saved, exports, onQueued }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [since] = useState(() => new Date(Date.now() - 60_000).toISOString());
  const tick = (key: string, on: boolean) => {
    const next = new Set(skip);
    if (on) next.delete(key);
    else next.add(key);
    setSkip(next);
  };
  const choose = async () => {
    const r = await api<{ folder: string | null }>("/api/choose-folder", { current: folder, prompt: "Save the podcast videos in:" });
    if (r.folder) setFolder(r.folder);
  };
  // Quick picks: tick only these and untick the rest.
  const allKeys = ["video", ...p.shorts.map((x) => x.id), "reel"];
  const only = (keep: string[]) => setSkip(new Set(allKeys.filter((k) => !keep.includes(k))));
  const shorts = p.shorts.filter((x) => !skip.has(x.id));
  const video = !skip.has("video");
  const reelQuoteCount = reelQuotes(p).length;
  const reel = reelQuoteCount > 0 && !skip.has("reel");
  const count = (video ? 1 : 0) + shorts.length + (reel ? 1 : 0);
  const go = async () => {
    setBusy(true);
    setError("");
    try {
      await api("/api/podcasts", { ...p, id });
      if (video) await api("/api/podcasts/export", { projectId: id, folder, name: p.name, ink: inkHex(p.colour) });
      for (const x of shorts) await api("/api/podcasts/export", { projectId: id, shortId: x.id, folder, name: p.name });
      if (reel) await api("/api/podcasts/export", { projectId: id, reel: true, folder, name: p.name });
      onQueued();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // This episode's exports: those going now, and those finished since the workspace opened.
  const mine = exports.filter((it) => (it.type as string) === "podcast" && it.props?.projectId === id && (ACTIVE.includes(it.status) || it.createdAt >= since)).slice(0, 8);
  const shortLabel = (x: PodcastShortItem) => (x.title?.trim() ? x.title.trim() : `Short ${timeLabel(x.from)}–${timeLabel(x.to)}`);
  return (
    <div className="podcast-export">
      <h3>Export</h3>
      <div className="podcast-folder">
        <button className="filebtn small" onClick={() => void choose()}>
          Folder…
        </button>
        <span className="hint" title={folder}>
          {folder ? folder.split("/").filter(Boolean).slice(-2).join("/") : "No folder chosen"}
        </span>
      </div>
      <div className="podcast-picks">
        <span className="hint">Tick:</span>
        <button className="link" onClick={() => only(allKeys)}>All</button>
        <button className="link" onClick={() => only([])}>None</button>
        <span className="hint">· Only:</span>
        <button className="link" onClick={() => only(["video"])}>Video</button>
        {p.shorts.length > 0 && (
          <button className="link" onClick={() => only(p.shorts.map((x) => x.id))}>
            {p.shorts.length > 1 ? "Shorts" : "Short"}
          </button>
        )}
        {reelQuoteCount > 0 && (
          <button className="link" onClick={() => only(["reel"])}>Reel</button>
        )}
      </div>
      <label className="check">
        <input type="checkbox" checked={video} onChange={(e) => tick("video", e.target.checked)} /> The video (MP4, 1080p)
      </label>
      {p.shorts.map((x) => (
        <label key={x.id} className="check">
          <input type="checkbox" checked={!skip.has(x.id)} onChange={(e) => tick(x.id, e.target.checked)} /> {shortLabel(x)} <span className="hint">(short)</span>
        </label>
      ))}
      {reelQuoteCount > 0 && (
        <label className="check">
          <input type="checkbox" checked={reel} onChange={(e) => tick("reel", e.target.checked)} /> The quote reel <span className="hint">(no sound)</span>
        </label>
      )}
      <button className="primary" disabled={busy || (!p.audio && (video || shorts.length > 0)) || !folder || !count} title={folder ? `Into ${folder}` : "Choose a folder first"} onClick={() => void go()}>
        {count > 1 ? `Export ${count} videos` : "Export"}
      </button>
      <p className="hint">
        {saved === "failed" ? "Couldn't save the project: check the app is still running." : saved === "saved" ? "Saved." : "Saving…"}
        {!p.audio && " Choose the episode's audio to export."}
        {video && " The captions (.srt), chapters and thumbnail go beside the video."}
      </p>
      {error && <p className="error">{error}</p>}
      {mine.length > 0 && (
        <ul className="podcast-jobs">
          {mine.map((it) => (
            <li key={it.id}>
              <div className="podcast-job-head">
                <span>{it.props?.shortId ? "Short" : it.props?.reel ? "Quote reel" : "Video"}</span>
                <span className="hint">
                  {it.status === "queued"
                    ? "waiting"
                    : ACTIVE.includes(it.status)
                      ? `${it.step ? it.step.toLowerCase() : "exporting"} ${Math.round((it.progress ?? 0) * 100)}%`
                      : it.status === "done"
                        ? "done"
                        : it.wasCancelled
                          ? "cancelled"
                          : "failed"}
                </span>
                {ACTIVE.includes(it.status) && (
                  <button className="link" onClick={() => api("/api/items/cancel", { id: it.id }).catch(() => {})}>
                    Cancel
                  </button>
                )}
                {it.status === "done" && it.file && (
                  <button className="link" onClick={() => api("/api/reveal", { file: it.file }).catch(() => {})}>
                    Show in Finder
                  </button>
                )}
              </div>
              {ACTIVE.includes(it.status) && (
                <div className="bar">
                  <div style={{ width: `${(it.progress ?? 0) * 100}%` }} />
                </div>
              )}
              {it.status === "done" && it.file && <div className="hint podcast-job-file">{it.file.split("/").pop()}</div>}
              {it.status === "failed" && it.error && <div className="error">{it.error}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
