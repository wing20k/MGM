// Faster exports (22 Dec 2026): a graphic that has come in and is waiting to go is the same picture for seconds at a time.
// The render page gives each frame a signature of everything it has drawn (or null when it can't be sure), and a frame
// with the signature of a recent one uses that one's picture rather than being captured again. Shared by all of an
// export's workers, as frames next to each other are drawn by different ones.

/** `reuse(signature, take)`: the picture for `signature`, taken now if it isn't one of the last `keep`. */
export const createFrameReuse = (keep = 6) => {
  const recent = new Map(); // signature → the picture, or the promise of it while it's being taken
  let reused = 0;
  const reuse = (signature, take) => {
    if (!signature) return take();
    const had = recent.get(signature);
    if (had) {
      reused++;
      recent.delete(signature); // back in as the newest
      recent.set(signature, had);
      return had;
    }
    const taking = take();
    recent.set(signature, taking);
    taking.catch(() => recent.delete(signature));
    if (recent.size > keep) recent.delete(recent.keys().next().value);
    return taking;
  };
  return { reuse, reused: () => reused };
};
