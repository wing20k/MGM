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

/** a > b, for "x.y.z" versions, with "x.y.z-beta.n" before x.y.z (betas compare by their number). */
export const newer = (a, b) => {
  const split = (v) => {
    const [core, pre = ""] = String(v).trim().replace(/^v/i, "").split("-");
    return { nums: core.split(".").map((n) => Number(n) || 0), pre };
  };
  const A = split(a);
  const B = split(b);
  for (let i = 0; i < 3; i++) if ((A.nums[i] ?? 0) !== (B.nums[i] ?? 0)) return (A.nums[i] ?? 0) > (B.nums[i] ?? 0);
  if (A.pre === B.pre) return false;
  if (!A.pre) return true; // a release is newer than its betas
  if (!B.pre) return false;
  const na = Number(A.pre.match(/\d+$/)?.[0] ?? 0);
  const nb = Number(B.pre.match(/\d+$/)?.[0] ?? 0);
  return na !== nb ? na > nb : A.pre > B.pre;
};
