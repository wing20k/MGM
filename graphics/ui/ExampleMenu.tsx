// Show me (16 Nov 2026): Show example opens a short list of a graphic's examples, each saying what it shows off. With
// one example it fills the form straight away, as it always has. While one is showing, Clear example puts back what was
// there, and ▾ beside it picks another.
import React, { useEffect, useRef, useState } from "react";
import type { Example } from "../src/mgm/examples.mjs";

export const ExampleMenu: React.FC<{ examples: Example[]; showing: boolean; onPick: (e: Example) => void; onClear: () => void }> = ({ examples, showing, onPick, onClear }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // A click anywhere else, or Esc, closes it.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), setOpen(false));
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => (window.removeEventListener("pointerdown", away), window.removeEventListener("keydown", esc));
  }, [open]);
  const none = !examples.length;
  const pick = (e: Example) => (setOpen(false), onPick(e));
  return (
    <div className="example-menu" ref={box}>
      {showing ? (
        <>
          <button title="Takes the example out, putting back what was there" onClick={onClear}>Clear example</button>
          {examples.length > 1 && (
            <button className="example-more" title="Show another example" aria-label="Show another example" onClick={() => setOpen(!open)}>▾</button>
          )}
        </>
      ) : (
        <button
          disabled={none}
          title={none ? "This graphic has no example" : examples.length > 1 ? "Examples of what this graphic can do, with made-up words" : "Fills the form with made-up words, to see how it looks"}
          onClick={() => (examples.length > 1 ? setOpen(!open) : pick(examples[0]))}
        >
          Show example{examples.length > 1 ? " ▾" : ""}
        </button>
      )}
      {open && (
        <div className="example-list" role="menu">
          {examples.map((e) => (
            <button key={e.name} role="menuitem" onClick={() => pick(e)}>
              <strong>{e.name}</strong>
              <span className="muted">{e.about}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
