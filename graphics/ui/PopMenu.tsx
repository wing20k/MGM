// A button with a list of actions, or a few controls, that opens beside it (23 Dec 2026). Drawn over the whole page, so a
// list that scrolls doesn't cut it off. A click anywhere else, Esc, or scrolling what's behind it closes it.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const GAP = 4;
const EDGE = 8;

export type MenuAction = { label: string; about?: string; disabled?: boolean; run: () => void };

/** `actions` makes it a menu; `children` a small panel, which stays open while it's used. */
export const PopMenu: React.FC<{
  label: React.ReactNode;
  name?: string; // for a button with no words
  title?: string;
  className?: string;
  disabled?: boolean;
  actions?: MenuAction[];
  children?: React.ReactNode | ((close: () => void) => React.ReactNode);
}> = ({ label, name, title, className, disabled, actions, children }) => {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  // Under the button and in line with its right edge, or above it if there's no room.
  useLayoutEffect(() => {
    const el = box.current;
    if (!open || !el || !button.current) return;
    const b = button.current.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = el;
    const under = b.bottom + GAP + h <= window.innerHeight - EDGE || b.top - GAP - h < EDGE;
    el.style.left = `${Math.max(EDGE, Math.min(window.innerWidth - EDGE - w, b.right - w))}px`;
    el.style.top = `${Math.max(EDGE, under ? Math.min(b.bottom + GAP, window.innerHeight - EDGE - h) : b.top - GAP - h)}px`;
    (el.querySelector<HTMLElement>("button:not(:disabled), select, input") ?? el).focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const inside = (e: Event) => e.target instanceof Node && (box.current?.contains(e.target) || button.current?.contains(e.target));
    const away = (e: Event) => void (!inside(e) && close());
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Only this closes, not the window it's in.
        e.preventDefault();
        close();
        button.current?.focus();
      } else if (e.key === "Tab" && actions) close();
      else if (actions && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        const all = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
        const at = all.indexOf(document.activeElement as HTMLElement);
        all[(at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + all.length) % all.length]?.focus();
      }
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("scroll", away, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("scroll", away, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", key, true);
    };
  }, [open, !actions]);

  return (
    <>
      <button ref={button} className={className} disabled={disabled} title={title} aria-label={name} aria-haspopup={actions ? "menu" : "dialog"} aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
      </button>
      {open &&
        createPortal(
          <div ref={box} className={`pop-menu${actions ? "" : " panel"}`} role={actions ? "menu" : "dialog"} aria-label={name} tabIndex={-1}>
            {actions?.map((a) => (
              <button key={a.label} role="menuitem" disabled={a.disabled} onClick={() => (close(), a.run())}>
                {a.label}
                {a.about && <span className="hint">{a.about}</span>}
              </button>
            ))}
            {typeof children === "function" ? children(close) : children}
          </div>,
          document.body,
        )}
    </>
  );
};
