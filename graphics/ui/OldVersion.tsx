// Settings › Updates: version 3, if it's still in ~/Applications, with a button that moves it to the Trash once
// someone's happy with this version (lib/oldVersion.mjs). Shows nothing when it isn't there.
import React, { useEffect, useState } from "react";
import { api } from "./api";
import { ConfirmModal } from "./ConfirmModal";

type Found = { found: { path: string; version: string } | null; running: boolean };

export const OldVersion: React.FC<{ flash: (msg: string) => void }> = ({ flash }) => {
  const [state, setState] = useState<Found | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const look = () =>
    api<Found>("/api/old-version")
      .then(setState)
      .catch(() => setState(null));
  useEffect(() => {
    void look();
  }, []);

  if (!state?.found) return null;
  const { path, version } = state.found;
  const shortPath = path.replace(/^\/Users\/[^/]+/, "~");

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await api("/api/old-version/remove", {});
      setAsking(false);
      flash(`Version ${version} is in the Trash.`);
      await look();
    } catch (e) {
      setError((e as Error).message);
      setAsking(false);
      await look();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: 18 }}>
      <h5 style={{ margin: "0 0 4px" }}>Version {version} is still installed</h5>
      <p className="hint" style={{ marginTop: 0 }}>
        It's in <code>{shortPath}</code>. Once you're happy with this version, move it to the Trash, so there's one
        Motion Graphics Maker to open. Your exports, settings and templates stay: this version uses them. If you pinned version {version} to the Dock,
        drag its icon off afterwards.
      </p>
      {state.running && <p className="hint">Version {version} is open: quit it first.</p>}
      {error && <p className="error">{error}</p>}
      <div className="deck-actions">
        <button disabled={busy || state.running} onClick={() => setAsking(true)}>
          Move version {version} to the Trash…
        </button>
        {state.running && <button onClick={() => void look()}>Check again</button>}
      </div>
      {asking && (
        <ConfirmModal
          title={`Move version ${version} to the Trash?`}
          message={`This moves ${shortPath} to the Trash. You can put it back from the Trash until it's emptied. Nothing you've made is in it.`}
          confirmLabel={busy ? "Moving…" : "Move to Trash"}
          danger
          busy={busy}
          onConfirm={() => void remove()}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
};
