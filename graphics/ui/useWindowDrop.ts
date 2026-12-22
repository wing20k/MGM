import { useEffect, useRef, useState } from "react";

/** Files dropped anywhere in the window go to `onDrop`, so a drop never opens the
 * file in a new tab. Returns whether files are being dragged over the window. */
export const useWindowDrop = (onDrop: (files: File[]) => void) => {
  const [dragging, setDragging] = useState(false);
  // The latest handler, so the listeners are added once.
  const ref = useRef(onDrop);
  ref.current = onDrop;
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    // A dialog with a drop zone of its own (a markers file) takes the drop instead.
    const own = () => !!document.querySelector(".markers-drop, .takes-drops");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e) || own()) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length && !own()) ref.current(files);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);
  return dragging;
};
