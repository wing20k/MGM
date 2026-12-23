// A graphic nobody wrote down, put on a script or deck's list by the editor (23 Dec 2026).
import { GRAPHICS, type GraphicType } from "../src/mgm/registry";
import { newId, type Props } from "./api";
import { type Cue, quoteAndSource } from "./script";

export type RowKind = GraphicType | "note";
/** The kinds there are, in the order of the editor's own row of them. */
export const ROW_KINDS: [string, GraphicType[]][] = [
  ["Words", ["framed", "sidePanel", "popupBox", "lowerThird", "quote", "callout"]],
  ["Data", ["stats", "chart", "table", "timeline", "eras", "flowchart"]],
  ["Pictures", ["fullSlide", "carousel", "pictures", "rebuilt", "clip", "custom"]],
];

const WORDS: RowKind[] = ["framed", "sidePanel", "popupBox", "quote"];
const TITLED: RowKind[] = ["chart", "table", "timeline", "eras", "flowchart", "carousel"];

/** What its box is for, and what to put in it. */
export const askFor = (kind: RowKind): { label: string; hint: string } =>
  kind === "quote" ? { label: "The quotation", hint: "“Its words” – who said them" }
  : kind === "sidePanel" ? { label: "Its points", hint: "One on each line" }
  : WORDS.includes(kind) ? { label: "Its words", hint: "Its words" }
  : kind === "lowerThird" ? { label: "Name", hint: "Name, then their role on the next line" }
  : TITLED.includes(kind) ? { label: "Its title", hint: "You can leave this empty" }
  : kind === "custom" ? { label: "What it should show", hint: "For its chatbot prompt" }
  : kind === "note" ? { label: "The note", hint: "Something to do or check" }
  : { label: "What it's of", hint: "Only shown on this list" };

/** The row: its words are in the graphic when it's opened, and with none it opens empty. */
export const ownRow = (kind: RowKind, text: string): Cue => {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const words = lines.join("\n");
  const label = kind === "note" ? "Note" : GRAPHICS[kind].label;
  const cue = { id: `add:${newId()}`, raw: words ? `${label}: ${lines.join(" / ")}` : label, pos: 0, from: 0, line: 0, inline: false, added: true as const };
  if (kind === "note") return { ...cue, kind: "note" };
  if (words && kind === "custom") return { ...cue, kind: "request", ask: words };
  if (words && WORDS.includes(kind)) return { ...cue, kind: "words", as: kind, ...(kind === "quote" ? quoteAndSource(words) : { words }) };
  const patch: Props = !words ? {} : kind === "lowerThird" ? { name: lines[0], line1: lines[1] ?? "", line2: lines.slice(2).join(", ") } : TITLED.includes(kind) ? { title: lines.join(" ") } : {};
  return { ...cue, kind: "made", make: [{ type: kind, label: GRAPHICS[kind].label, patch }] };
};
