import { useCallback, useEffect, useRef, useState } from "react";

// Changes this close together are one step: typing a word, or dragging a slider or marker.
const SAME_STEP = 600;
const MOST_STEPS = 100;

const isTextField = (el: EventTarget | null) => {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
  return el instanceof HTMLInputElement && !["checkbox", "radio", "range", "color", "file", "button"].includes(el.type);
};

/**
 * Undo and redo for the graphics. It watches `state` rather than being told about each
 * change, so nothing that changes a graphic can forget to be undoable. `view` (which
 * graphic is showing) isn't a step of its own, but goes with each one, so undoing shows
 * what changed. In a text box, ⌘Z is the box's own undo.
 */
export const useUndo = <S extends object, V>(state: S, view: V, apply: (state: S, view: V) => void) => {
  type Step = { state: S; view: V };
  const past = useRef<Step[]>([]);
  const future = useRef<Step[]>([]);
  const base = useRef<Step>({ state, view });
  const lastChange = useRef(0);
  // The next change comes from here (undo, redo, or a draft coming back), so isn't a step.
  const quiet = useRef<"keep" | "forget" | null>(null);
  const [, redraw] = useState(0);
  const refresh = () => redraw((n) => n + 1);

  useEffect(() => {
    if (base.current.state === state || Object.keys(state).every((k) => base.current.state[k as keyof S] === state[k as keyof S])) return;
    if (quiet.current) {
      if (quiet.current === "forget") past.current = [];
      if (quiet.current === "forget") future.current = [];
      quiet.current = null;
    } else {
      const now = Date.now();
      if (now - lastChange.current > SAME_STEP) past.current = [...past.current, base.current].slice(-MOST_STEPS);
      future.current = [];
      lastChange.current = now;
    }
    base.current = { state, view };
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...Object.values(state)]);
  // Declared after the one above, so a change that also switches graphic remembers the one it came from.
  useEffect(() => {
    base.current = { ...base.current, view };
  }, [view]);

  const move = useCallback((from: { current: Step[] }, to: { current: Step[] }) => {
    const step = from.current[from.current.length - 1];
    if (!step) return;
    from.current = from.current.slice(0, -1);
    to.current = [...to.current, base.current];
    quiet.current = "keep";
    lastChange.current = 0;
    apply(step.state, step.view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const undo = useCallback(() => move(past, future), [move]);
  const redo = useCallback(() => move(future, past), [move]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z" || isTextField(e.target)) return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  return {
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    /** The next change (a draft coming back) starts the history afresh. */
    forget: useCallback(() => void (quiet.current = "forget"), []),
  };
};
