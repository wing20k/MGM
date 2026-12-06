// Premiere Pro (4 Dec 2026): whether the panel inside Premiere is checking in, and what's open there. The panel calls
// the app every 2 s, so this only asks the app (every 3 s while Premiere is ticked in Settings).
import { useEffect, useState } from "react";
import { api, type Props, useFeatures } from "./api";
import { matchRate } from "./frameRates";

export type PremiereSequence = { name: string; fps: number; width?: number; height?: number };
export type PremiereStatus = {
  connected: boolean;
  sequence: PremiereSequence | null;
  project: { name: string; path: string } | null;
  panelVersion: string;
  outOfDate: boolean; // the installed panel isn't the one this app ships
  waiting: number;
};

export const OUT_OF_DATE = "The Premiere panel is out of date: click Install the Premiere panel in Settings › Integrations.";

export const usePremiere = (): PremiereStatus | null => {
  const { premiereEnabled } = useFeatures();
  const [status, setStatus] = useState<PremiereStatus | null>(null);
  useEffect(() => {
    if (!premiereEnabled) {
      setStatus(null);
      return;
    }
    let live = true;
    const ask = () =>
      api<PremiereStatus>("/api/premiere").then(
        (s) => live && setStatus(s),
        () => live && setStatus(null),
      );
    void ask();
    const t = setInterval(ask, 3000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [premiereEnabled]);
  return status;
};

/**
 * Where the graphic goes on the open sequence: its start marker, if it was timed from a markers file of a sequence by
 * that name (Premiere names the file after the sequence), otherwise the playhead.
 */
export const premiereSpot = (props: Props, seq: PremiereSequence | null | undefined): { at: number | null; marked: boolean } => {
  const m = props.premiereAt;
  const marked = !!seq && !!m && typeof m.seconds === "number" && typeof m.sequence === "string" && m.sequence === seq.name;
  return { at: marked ? m.seconds : null, marked };
};

/** The Export bar's Frame rate for a sequence: its own (6 Dec 2026), or nothing for a rate exports can't have. */
export const fpsForSequence = (seq: { fps?: number } | null | undefined): number | null => matchRate(seq?.fps);

/** The Export bar's Size for a sequence: 1080p unless it's bigger than 1080. */
export const sizeForSequence = (seq: { height?: number | null } | null | undefined): "4k" | "1080" | null =>
  seq?.height ? (seq.height > 1080 ? "4k" : "1080") : null;
