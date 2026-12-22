// Saved sets (22 Dec 2026): a script with the graphics made from it, each a file of its own (data/sets/<id>.json), as
// podcast projects are. The page keeps one open and writes it back as it changes.
import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";

const setId = (id) => (typeof id === "string" && /^[a-z0-9-]{6,40}$/.test(id) ? id : null);
const DECK = /^[0-9a-f]{12}\.(pptx|ppt|key|pdf)$/;

export const setStore = (dir) => {
  const file = (id) => path.join(dir, `${id}.json`);
  const read = async (id) => {
    if (!setId(id)) return null;
    try {
      const s = JSON.parse(await fsp.readFile(file(id), "utf8"));
      return s && Array.isArray(s.lines) ? { ...s, id } : null;
    } catch {
      return null;
    }
  };
  const all = async () => {
    const names = (await fsp.readdir(dir).catch(() => [])).filter((f) => f.endsWith(".json"));
    return (await Promise.all(names.map((f) => read(f.slice(0, -5))))).filter(Boolean);
  };
  // One write at a time, so two saves of a set can't land in the wrong order.
  let last = Promise.resolve();
  const inTurn = (job) => {
    const done = last.then(job);
    last = done.catch(() => {});
    return done;
  };
  return {
    read,
    list: async () =>
      (await all())
        .map((s) => ({ id: s.id, name: String(s.name ?? ""), updatedAt: String(s.updatedAt ?? ""), graphics: Object.keys(s.graphics ?? {}).length }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    save: (body) =>
      inTurn(async () => {
        if (!Array.isArray(body?.lines)) throw new Error("That isn't a script's set.");
        const id = setId(body.id) ?? `${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
        const updatedAt = new Date().toISOString();
        await fsp.mkdir(dir, { recursive: true });
        await fsp.writeFile(`${file(id)}.partial`, JSON.stringify({ ...body, id, updatedAt }));
        await fsp.rename(`${file(id)}.partial`, file(id));
        return { id, updatedAt };
      }),
    // Removed sets go to sets/removed, not away: they can be put back by hand.
    remove: (id) =>
      inTurn(async () => {
        if (!(await read(id))) return false;
        await fsp.mkdir(path.join(dir, "removed"), { recursive: true });
        await fsp.rename(file(id), path.join(dir, "removed", `${id}.json`));
        return true;
      }),
    /** The decks sets use, which stay when they drop off Recent decks. */
    decks: async () => new Set((await all()).flatMap((s) => Object.values(s.decks ?? {}).map((d) => String(d?.file ?? ""))).filter((f) => DECK.test(f))),
  };
};
