// A copy of an older version's data folder, made before this version first uses it. 4.0 shares the folder 3.x used
// (exports list, settings, draft, uploads), so a Mac that has to go back to 3.x can put the copy back. The marker,
// `version-4.json`, says it's been done; a folder with no settings.json is new, so it's only marked.
import fs from "node:fs";
import path from "node:path";

export const MARKER = "version-4.json";

// The desktop app's own browser files share the folder: caches and sign-ins, not the user's work.
const BROWSER_FILES = new Set([
  "Cache",
  "Code Cache",
  "GPUCache",
  "DawnCache",
  "DawnGraphiteCache",
  "DawnWebGPUCache",
  "blob_storage",
  "Local Storage",
  "Session Storage",
  "Shared Dictionary",
  "IndexedDB",
  "Service Worker",
  "WebStorage",
  "Crashpad",
  "Cookies",
  "Cookies-journal",
  "DIPS",
  "DIPS-journal",
  "Network Persistent State",
  "Preferences",
  "TransportSecurity",
  "Trust Tokens",
  "Trust Tokens-journal",
  "window-bounds.json",
]);
const isBrowserFile = (name) => BROWSER_FILES.has(name) || name.startsWith("Singleton");

const today = (now) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
};

/**
 * Copies `dataDir` beside itself as "<name> backup <date>" if an older version used it and it hasn't been copied yet.
 * Synchronous, so it runs before anything else writes there. Returns the copy's path, or null when none was needed.
 * If the copy fails, the folder isn't marked, so the next start tries again.
 */
export const backUpOlderData = (dataDir, { now = new Date(), log = console.log } = {}) => {
  const marker = path.join(dataDir, MARKER);
  if (fs.existsSync(marker)) return null;
  const mark = (extra = {}) => {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(marker, JSON.stringify({ at: now.toISOString(), ...extra }, null, 2) + "\n");
  };
  if (!fs.existsSync(path.join(dataDir, "settings.json"))) {
    mark();
    return null;
  }
  const base = `${path.basename(dataDir)} backup ${today(now)}`;
  let dest = path.join(path.dirname(dataDir), base);
  for (let n = 2; fs.existsSync(dest); n++) dest = path.join(path.dirname(dataDir), `${base} ${n}`);
  try {
    fs.cpSync(dataDir, dest, {
      recursive: true,
      preserveTimestamps: true,
      verbatimSymlinks: true,
      filter: (src) => {
        const rel = path.relative(dataDir, src);
        if (!rel) return true;
        const top = rel.split(path.sep)[0];
        return !isBrowserFile(top);
      },
    });
    mark({ backup: dest });
    log(`Backed up the data folder from an earlier version to ${dest}`);
    return dest;
  } catch (err) {
    log(`Couldn't back up the data folder (${err?.message ?? err}); it will be tried again next time.`);
    return null;
  }
};
