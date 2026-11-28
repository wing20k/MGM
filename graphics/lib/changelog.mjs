// Reads CHANGELOG.md: "## 1.2.3" headings, each followed by "- " lines.
// Returns { "1.2.3": ["line", …], … }.
export const parseChangelog = (text) => {
  const notes = {};
  let version = null;
  for (const line of text.split("\n")) {
    const heading = line.match(/^##\s+(\d+\.\d+\.\d+)\s*$/);
    if (heading) {
      version = heading[1];
      notes[version] = [];
    } else if (version && /^\s*-\s+/.test(line)) {
      notes[version].push(line.replace(/^\s*-\s+/, "").trim());
    }
  }
  return notes;
};

/** a > b, for "x.y.z" versions. */
export const newer = (a, b) => {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
};
