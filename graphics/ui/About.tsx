// Settings › About (2 Dec 2026): what the app is, its version and licence, where help comes from, and the free software
// it's made with. The app menu's About Motion Graphics Maker opens it.
import React, { useEffect, useState } from "react";
import { api } from "./api";

type About = { version: string; dev: boolean; licence: string; githubRepo: string; supportContact: string; brandName: string };

// What the app includes, with each one's licence. FFmpeg is built from the official source without its GPL or non-free
// parts (scripts/build-ffmpeg.mjs), so it stays under the LGPL and can be replaced.
const MADE_WITH: [string, string, string][] = [
  ["Electron and Chromium", "MIT and BSD licences", "https://www.electronjs.org"],
  ["FFmpeg", "LGPL 2.1 or later, built from the official source", "https://ffmpeg.org/download.html"],
  ["React", "MIT licence", "https://react.dev"],
  ["Express", "MIT licence", "https://expressjs.com"],
  ["JSZip", "MIT licence", "https://stuk.github.io/jszip/"],
  ["d3-geo and topojson-client", "ISC licence", "https://d3js.org"],
  ["Source Sans 3 and Source Serif 4", "SIL Open Font License 1.1", "https://fonts.adobe.com/fonts/source-sans"],
  ["Natural Earth map data", "Public domain", "https://www.naturalearthdata.com"],
];

// The maker's Ko-fi page, the same one as the repo's Sponsor button (.github/FUNDING.yml).
const KO_FI = "https://ko-fi.com/wing20k";

const contactLink = (c: string) => (/^\S+@\S+\.\S+$/.test(c) ? `mailto:${c}` : /^https?:\/\//.test(c) ? c : null);

export const AboutPane: React.FC = () => {
  const [about, setAbout] = useState<About | null>(null);
  const [showLicence, setShowLicence] = useState(false);
  useEffect(() => {
    api<About>("/api/about")
      .then(setAbout)
      .catch(() => setAbout(null));
  }, []);
  const support = about?.supportContact?.trim() ?? "";
  const supportHref = support ? contactLink(support) : null;
  return (
    <div className="settings-pane about-pane">
      <div className="about-head">
        <img src="/icon.png" alt="" width={72} height={72} />
        <div>
          <h4 className="settings-pane-title" style={{ margin: 0 }}>Motion Graphics Maker</h4>
          <div className="hint" style={{ marginTop: 2 }}>
            Version {about?.version ?? "…"}
            {about?.dev ? " (development copy)" : ""}
          </div>
        </div>
      </div>
      <p>
        Makes on-brand motion graphics (lower thirds, slides, charts, maps and more) and exports them as video for your
        editing software. It runs on this Mac: nothing you make is sent anywhere.
      </p>
      <p>
        Free and open source under the MIT licence. © 2026 Motion Graphics Maker contributors.{" "}
        <button className="link" onClick={() => setShowLicence((v) => !v)}>
          {showLicence ? "Hide the licence" : "Read the licence"}
        </button>
      </p>
      {showLicence && about?.licence && <pre className="about-licence">{about.licence}</pre>}

      <h5>Help</h5>
      <p className="hint" style={{ marginTop: 0 }}>
        {support ? (
          <>
            For help with {about?.brandName ? `${about.brandName}'s` : "this"} setup, contact{" "}
            {supportHref ? (
              <a href={supportHref} target="_blank" rel="noreferrer">
                {support}
              </a>
            ) : (
              support
            )}
            .{" "}
          </>
        ) : null}
        {about?.githubRepo ? (
          <>
            The project, its releases and its issues are at{" "}
            <a href={`https://github.com/${about.githubRepo}`} target="_blank" rel="noreferrer">
              github.com/{about.githubRepo}
            </a>
            .
          </>
        ) : (
          "The version menu's Copy debug info gives what a bug report needs."
        )}
      </p>

      <h5>Support the project</h5>
      <p className="hint" style={{ marginTop: 0 }}>
        The app is free and always will be. If it saves you time, you can buy the maker a coffee at{" "}
        <a href={KO_FI} target="_blank" rel="noreferrer" style={{ whiteSpace: "nowrap" }}>
          ko-fi.com/wing20k
        </a>
        .
      </p>

      <h5>Made with</h5>
      <ul className="about-credits">
        {MADE_WITH.map(([name, licence, href]) => (
          <li key={name}>
            <a href={href} target="_blank" rel="noreferrer">
              {name}
            </a>{" "}
            <span className="muted">· {licence}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
