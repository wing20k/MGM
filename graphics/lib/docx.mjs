// A Word document's words (22 Dec 2026), for the script reader: its paragraphs in order, with which are list items.
// Tracked deletions, comments, footnotes and anything hidden are left out, as they'd be if it were printed.
import JSZip from "jszip";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : ENTITIES[name] ?? m));

/** Paragraphs from word/document.xml: { text, bullet }. */
export const docxParagraphs = (xml) => {
  const body = xml
    .replace(/<w:(del|moveFrom)\b(?![^>]*\/>)[^>]*>[\s\S]*?<\/w:\1>/g, "")
    // A text box is written twice, for new and old versions of Word.
    .replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/g, "");
  const out = [];
  // Paragraphs can hold others (a text box), so they're followed tag by tag rather than matched whole.
  const open = [];
  const tags = /<w:p\b(?:\s[^>]*)?(\/?)>|<\/w:p>|<w:numPr\b(?:\s[^>]*)?>|<w:r\b(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g;
  for (let m; (m = tags.exec(body)); ) {
    if (m[0] === "</w:p>") {
      const p = open.pop();
      if (p) out[p.at] = { text: p.text.replace(/\u00a0/g, " ").trimEnd(), bullet: p.bullet };
    } else if (m[0].startsWith("<w:p")) {
      out.push(null);
      if (m[1]) out[out.length - 1] = { text: "", bullet: false };
      else open.push({ at: out.length - 1, text: "", bullet: false });
    } else if (m[0].startsWith("<w:numPr")) {
      if (open.length) open.at(-1).bullet = true;
    } else {
      // A run with a text box in it: step inside, to its own paragraphs.
      if (/<w:txbxContent\b/.test(m[0])) {
        tags.lastIndex = m.index + m[0].indexOf(">") + 1;
        continue;
      }
      if (!open.length || /<w:vanish\s*\/>/.test(m[2])) continue;
      for (const t of m[2].matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>|<w:(tab|br|cr|noBreakHyphen)\b[^>]*\/>/g))
        open.at(-1).text += t[2] ? { tab: "\t", br: "\n", cr: "\n", noBreakHyphen: "-" }[t[2]] : decode(t[1]);
    }
  }
  // A line break inside a paragraph is a line of its own here.
  return out.filter(Boolean).flatMap((p) => p.text.split("\n").map((text) => ({ text: text.trim(), bullet: p.bullet })));
};

export const readDocx = async (buffer) => {
  let xml;
  try {
    xml = await (await JSZip.loadAsync(buffer)).file("word/document.xml")?.async("string");
  } catch {
    xml = null;
  }
  if (!xml) throw new Error("That isn't a Word document (.docx) that can be read. Save it as .docx, or paste the words in.");
  return docxParagraphs(xml);
};
