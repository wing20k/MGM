// The page heading (version, dev tag, Quit), the update banners, and the screen
// that covers the page while the app stops, updates or goes back a version.

import React, { useEffect, useState } from "react";
import { api, type Config, storage } from "./api";
import { ConfirmModal } from "./ConfirmModal";

// "1.0.0" shows as 1.0; "1.2.3" stays 1.2.3.
const shortVersion = (v: string) => v.replace(/\.0$/, "");

type Notes = { version: string; lines: string[] }[];
type UpdateDownload = {
  active: boolean;
  version: string | null;
  file: string | null;
  received: number;
  total: number;
  done: boolean;
  error: string | null;
};

type UpdateInfo = {
  installed: boolean;
  source?: "github" | "team" | "off";
  current: string;
  latest: string | null;
  available: boolean;
  notes: Notes;
  url?: string | null;
  downloadUrl?: string | null;
  downloadName?: string | null;
  canInAppUpdate?: boolean;
  download?: UpdateDownload;
  previous?: string | null;
};

// The version an update is going to, remembered across the reload that follows it
// (ours, or Vite's own when the server comes back) to say how it went.
const UPDATED_KEY = "mgm-updated-to";
// The app window's size, remembered here as Chrome doesn't remember it for these windows.
const WINDOW_KEY = "mgm-window-size";
const WINDOW_W = 1920;
const WINDOW_H = 1080;

/** What's new, one list per version; the version headings only when there's more than one. */
const WhatsNew: React.FC<{ notes: Notes }> = ({ notes }) => (
  <div className="whats-new">
    {notes.map((n) => (
      <div key={n.version}>
        {notes.length > 1 && <div className="whats-new-version">{shortVersion(n.version)}</div>}
        <ul>
          {n.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    ))}
  </div>
);
// "running" is normal use; the others cover the page while the server is away.
type Phase =
  | { kind: "running" }
  | { kind: "stopped" }
  | { kind: "updating"; to: string }
  | { kind: "update-failed"; to: string; still: string }
  | { kind: "going-back"; to: string }
  | { kind: "go-back-failed"; to: string; still: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits for the server to go away and come back as another version, then reloads. */
const waitForVersion = async (key: string | null, from: string, to: string, onFail: (still: string) => void) => {
  let wentAway = false;
  const deadline = Date.now() + 15 * 60_000;
  while (Date.now() < deadline) {
    await sleep(2000);
    try {
      const c = await api<{ version: string }>("/api/config");
      if (c.version === to) return window.location.reload();
      if (wentAway && c.version === from) {
        if (key) storage.set(key, null);
        return onFail(from);
      }
    } catch {
      wentAway = true;
    }
  }
  onFail(from);
};

// `children` go in the heading bar between the title and Quit (tools, notices).
// `pageDetails` adds what only the page knows to Copy debug info.
export const Header: React.FC<{ config: Config | null; pageDetails?: () => string; children?: React.ReactNode }> = ({ config, pageDetails, children }) => {
  const version = config?.version ?? "";
  const dev = !!config?.dev;
  const support = config?.supportContact?.trim() || "";
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [download, setDownload] = useState<UpdateDownload | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "running" });
  const [justUpdated, setJustUpdated] = useState<Notes | null>(null);
  const [versionMenu, setVersionMenu] = useState(false);
  const [confirmKind, setConfirmKind] = useState<null | "quit" | "quit-force" | "go-back">(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [headerError, setHeaderError] = useState("");
  // `shown`: the details in a box to copy by hand, when the browser won't let the page copy (or they couldn't be got).
  const [copied, setCopied] = useState<"" | "busy" | "done" | { shown: string }>("");
  // Environment and log details for troubleshooting, copied to the clipboard.
  const copyDetails = async () => {
    setCopied("busy");
    const page = [`Motion Graphics Maker debug info, ${new Date().toLocaleString("en-GB")}`, pageDetails?.() ?? ""].filter(Boolean).join("\n");
    const text = fetch("/api/debug-info").then((r) => {
      if (!r.ok) throw new Error(`The app answered ${r.status}`);
      return r.text().then((server) => `${page}\n${server}`);
    });
    try {
      // Handed over as a promise: asking Resolve can take a few seconds, longer than the click lets a page copy for.
      if (typeof ClipboardItem !== "undefined") await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
      else await navigator.clipboard.writeText(await text);
      setCopied("done");
    } catch {
      setCopied({ shown: await text.catch((e: Error) => `${page}\nThe app's own details couldn't be got: ${e.message}`) });
    }
  };
  const [serverGone, setServerGone] = useState(false);

  // After an update's reload: say how it went.
  useEffect(() => {
    if (!config) return;
    const to = storage.get(UPDATED_KEY);
    storage.set(UPDATED_KEY, null);
    if (to === config.version) setJustUpdated([{ version: config.version, lines: config.notes }]);
    else if (to) setPhase({ kind: "update-failed", to, still: config.version });
  }, [config]);

  // Dev copy: which code is running, and whether it needs a restart to see
  // template or server changes. Checked every few seconds.
  const [devInfo, setDevInfo] = useState<{ commit?: string; changes?: boolean; startedAt?: number; restart?: boolean }>({});
  useEffect(() => {
    if (!dev) return;
    const check = () => api<typeof devInfo>("/api/dev").then(setDevInfo).catch(() => {});
    check();
    const id = setInterval(check, 5000);
    return () => clearInterval(id);
  }, [dev]);

  // Held open while the page is: closing the window stops an installed app, as Quit
  // does (server.mjs). It reconnects by itself after a restart or update.
  useEffect(() => {
    const presence = new EventSource("/api/presence");
    // It reconnects by itself. A few seconds' grace, so a reload or restart doesn't flash this.
    let timer: ReturnType<typeof setTimeout> | undefined;
    presence.onopen = () => {
      clearTimeout(timer);
      timer = undefined;
      setServerGone(false);
    };
    presence.onerror = () => {
      timer ??= setTimeout(() => setServerGone(true), 4000);
    };
    return () => {
      clearTimeout(timer);
      presence.close();
    };
  }, []);

  // In the app's own window (the server opens it with ?window=app, as Chrome reports a
  // toolbar even there), open at the size it last had: the size of a 1080p screen to begin
  // with, or the whole screen if that's smaller, in the middle of the screen it's on.
  useEffect(() => {
    if (new URLSearchParams(location.search).get("window") !== "app") return;
    const s = screen as Screen & { availLeft?: number; availTop?: number };
    let saved: { w?: number; h?: number } = {};
    try {
      saved = JSON.parse(storage.get(WINDOW_KEY) ?? "{}");
    } catch {}
    const w = Math.min(saved.w ?? WINDOW_W, s.availWidth);
    const h = Math.min(saved.h ?? WINDOW_H, s.availHeight);
    if (window.outerWidth !== w || window.outerHeight !== h) {
      window.resizeTo(w, h);
      window.moveTo((s.availLeft ?? 0) + (s.availWidth - w) / 2, (s.availTop ?? 0) + (s.availHeight - h) / 2);
    }
    // Remember a size someone drags it to. Not until the move above has settled.
    let timer: ReturnType<typeof setTimeout>;
    const remember = () => {
      clearTimeout(timer);
      timer = setTimeout(() => storage.set(WINDOW_KEY, JSON.stringify({ w: window.outerWidth, h: window.outerHeight })), 600);
    };
    const start = setTimeout(() => window.addEventListener("resize", remember), 1500);
    return () => {
      clearTimeout(start);
      clearTimeout(timer);
      window.removeEventListener("resize", remember);
    };
  }, []);

  // Check configured update source (GitHub Releases or Team Folder) now and every half hour.
  useEffect(() => {
    const check = () =>
      api<UpdateInfo>("/api/update")
        .then((info) => {
          setUpdate(info);
          if (info.download?.active || info.download?.done || info.download?.error) setDownload(info.download);
        })
        .catch(() => {});
    check();
    const id = setInterval(check, 30 * 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!download?.active) return;
    const id = setInterval(() => {
      api<{ download: UpdateDownload }>("/api/update/status")
        .then((r) => setDownload(r.download))
        .catch(() => {});
    }, 500);
    return () => clearInterval(id);
  }, [download?.active]);

  const downloadUpdate = async () => {
    if (!update?.latest) return;
    setHeaderError("");
    try {
      const r = await api<{ ok: boolean; download?: UpdateDownload; openedUrl?: string | null }>("/api/update/download", {});
      if (r.download) setDownload(r.download);
    } catch (err) {
      setHeaderError((err as Error).message);
    }
  };

  const skipUpdate = async () => {
    if (!update?.latest) return;
    const v = update.latest;
    setDismissedVersion(v);
    await api("/api/update/skip", { version: v }).catch(() => {});
    setUpdate((u) => (u ? { ...u, available: false } : u));
  };

  const runQuit = async (force: boolean) => {
    setConfirmBusy(true);
    try {
      await api("/api/quit", force ? { force: true } : {});
    } catch {
      if (!force) {
        setConfirmBusy(false);
        setConfirmKind("quit-force");
        return;
      }
    }
    setConfirmBusy(false);
    setConfirmKind(null);
    setPhase({ kind: "stopped" });
    // The app's own window can close itself; a browser tab may not, and keeps the message.
    window.close();
  };

  const startUpdate = async () => {
    if (!update?.latest) return;
    const to = update.latest;
    setHeaderError("");
    try {
      await api("/api/update", {});
    } catch (err) {
      setHeaderError((err as Error).message);
      return;
    }
    storage.set(UPDATED_KEY, to);
    setPhase({ kind: "updating", to });
    waitForVersion(UPDATED_KEY, update.current, to, (still) => setPhase({ kind: "update-failed", to, still }));
  };

  const runGoBack = async () => {
    const to = update?.previous;
    if (!to) return;
    setConfirmBusy(true);
    setHeaderError("");
    try {
      await api("/api/go-back", {});
    } catch (err) {
      setConfirmBusy(false);
      setConfirmKind(null);
      setHeaderError((err as Error).message);
      return;
    }
    setConfirmBusy(false);
    setConfirmKind(null);
    // No flag to remember this across a reload, unlike an update: the older version's
    // page wouldn't know to clear it.
    setPhase({ kind: "going-back", to });
    waitForVersion(null, update.current, to, (still) => setPhase({ kind: "go-back-failed", to, still }));
  };

  return (
    <>
      {serverGone && <div className="server-gone">The app has stopped running. Start it again, and this window will pick up by itself.</div>}
      <header>
        <h1>
          Motion Graphics Maker{" "}
          {version && (
            // The version opens a menu: debug info, and going back to the version the last update replaced.
            <button
              className="version"
              onClick={() => {
                setVersionMenu((m) => !m);
                setCopied("");
              }}
              title="Version options and debug info"
            >
              V{shortVersion(version)}
            </button>
          )}
          {dev && (
            <span
              className={`dev-tag${devInfo.restart ? " stale" : ""}`}
              title={
                devInfo.restart
                  ? "Server code changed after this started: stop and run npm start again to see changes."
                  : "The version number only changes at a release. This is the commit the dev copy started from; + means uncommitted changes were included."
              }
            >
              dev
              {devInfo.commit && ` · ${devInfo.commit}${devInfo.changes ? "+" : ""}`}
              {devInfo.startedAt && ` · started ${new Date(devInfo.startedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}
              {devInfo.restart && " · restart to see changes"}
            </span>
          )}
        </h1>
        {versionMenu && (
          <div className="version-menu">
            <p>
              Something not working? Copy the debug info below{support ? ` and send it to ${support}` : " and include it in your bug report or support message"}.
            </p>
            <button disabled={copied === "busy"} onClick={copyDetails}>
              {copied === "busy" ? "Copying…" : "Copy debug info"}
            </button>
            {copied === "done" && <span className="hint"> Copied</span>}
            {typeof copied === "object" && (
              <>
                <p className="hint">The browser wouldn't copy them: they're selected below, so press ⌘C.</p>
                <textarea className="version-details" readOnly value={copied.shown} ref={(el) => el?.select()} />
              </>
            )}
            {update?.previous && (
              <>
                <p className="version-back">
                  You're on version {shortVersion(update.current)}. If something's wrong with it, you can go back to the
                  version you had before.
                </p>
                <button
                  onClick={() => {
                    setVersionMenu(false);
                    setConfirmKind("go-back");
                  }}
                >
                  Go back to {shortVersion(update.previous)}
                </button>{" "}
              </>
            )}
            <div className="version-close">
              <button onClick={() => setVersionMenu(false)}>Close</button>
            </div>
          </div>
        )}
        {children}
        <button className="quit" onClick={() => setConfirmKind("quit")}>
          Quit
        </button>
      </header>
      {headerError && (
        <div className="banner">
          <div className="banner-row">
            <span className="error" style={{ margin: 0 }}>{headerError}</span>
            <button onClick={() => setHeaderError("")}>Dismiss</button>
          </div>
        </div>
      )}

      {update?.available && dismissedVersion !== update.latest && (
        <div className="banner update">
          <div className="banner-row">
            <span>
              Version {shortVersion(update.latest!)} is available (you have {shortVersion(update.current)}).
              {download?.active &&
                ` Downloading… ${download.total > 0 ? `${Math.min(100, Math.round((download.received / download.total) * 100))}%` : `${Math.round(download.received / (1024 * 1024))} MB`}`}
              {download?.done && " Downloaded — drag the new app into Applications to finish updating."}
              {download?.error && ` (${download.error})`}
            </span>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {update.canInAppUpdate ? (
                <button onClick={startUpdate}>Update and restart</button>
              ) : download?.done ? (
                <button onClick={() => void api("/api/update/open", { file: download.file })}>Open installer</button>
              ) : (
                <button disabled={download?.active} onClick={downloadUpdate}>
                  {download?.active ? "Downloading…" : update.downloadUrl ? "Download update" : "View release"}
                </button>
              )}
              <button onClick={() => setDismissedVersion(update.latest)}>Later</button>
              <button onClick={skipUpdate}>Skip this version</button>
            </div>
          </div>
          {update.notes.length > 0 && <WhatsNew notes={update.notes} />}
        </div>
      )}
      {justUpdated && (
        <div className="banner update">
          <div className="banner-row">
            <span>Updated to version {shortVersion(justUpdated[0].version)}.</span>
            <button onClick={() => setJustUpdated(null)}>OK</button>
          </div>
          {justUpdated[0].lines.length > 0 && <WhatsNew notes={justUpdated} />}
        </div>
      )}

      {phase.kind !== "running" && (
        <div className="overlay">
          <div>
            {phase.kind === "stopped" && (
              <>
                <h2>Motion Graphics Maker has stopped</h2>
                <p>Open it again from the Dock. You can close this window.</p>
              </>
            )}
            {phase.kind === "updating" && (
              <>
                <h2>Updating to version {shortVersion(phase.to)}…</h2>
                <p>This takes a minute or so. The page reloads by itself when it's done.</p>
              </>
            )}
            {phase.kind === "update-failed" && (
              <>
                <h2>The update didn't work</h2>
                <p>
                  You're still on version {shortVersion(phase.still)}, and the app has reopened. Check{" "}
                  <code>update.log</code> in <code>~/Applications/Motion Graphics Maker</code>
                  {support ? ` or send it to ${support}` : ""}.
                </p>
                <button onClick={() => window.location.reload()}>Back to the app</button>
              </>
            )}
            {phase.kind === "going-back" && (
              <>
                <h2>Going back to version {shortVersion(phase.to)}…</h2>
                <p>The page reloads by itself when it's done.</p>
              </>
            )}
            {phase.kind === "go-back-failed" && (
              <>
                <h2>Going back didn't work</h2>
                <p>
                  You're still on version {shortVersion(phase.still)}. Check <code>update.log</code> in{" "}
                  <code>~/Applications/Motion Graphics Maker</code>
                  {support ? ` or send it to ${support}` : ""}.
                </p>
                <button onClick={() => window.location.reload()}>Back to the app</button>
              </>
            )}
          </div>
        </div>
      )}
      {confirmKind === "quit" && (
        <ConfirmModal
          title="Quit Motion Graphics Maker?"
          message="This stops the local app server and closes the window."
          confirmLabel={confirmBusy ? "Quitting…" : "Quit"}
          danger
          busy={confirmBusy}
          onConfirm={() => void runQuit(false)}
          onCancel={() => setConfirmKind(null)}
        />
      )}
      {confirmKind === "quit-force" && (
        <ConfirmModal
          title="An export is still running"
          message="Quitting now will cancel the export in progress. Quit anyway?"
          confirmLabel={confirmBusy ? "Quitting…" : "Quit anyway"}
          cancelLabel="Keep running"
          danger
          busy={confirmBusy}
          onConfirm={() => void runQuit(true)}
          onCancel={() => setConfirmKind(null)}
        />
      )}
      {confirmKind === "go-back" && update?.previous && (
        <ConfirmModal
          title={`Go back to version ${shortVersion(update.previous)}?`}
          message="The app will restart on the previous version. You can update again from the banner."
          confirmLabel={confirmBusy ? "Restarting…" : "Go back"}
          busy={confirmBusy}
          onConfirm={() => void runGoBack()}
          onCancel={() => setConfirmKind(null)}
        />
      )}
    </>
  );
};
