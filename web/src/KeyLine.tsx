import { useCallback, useEffect, useState } from "react";

/** How long the key line stays once it showed, unless a choice or a send takes it first. */
const KEY_LINE_MS = 4000;

/**
 * A value that shows for `ms` after it was last set: `show` sets it (a second `show`, even of the same value, restarts
 * the wait), `clear` takes it away at once. Gives the value, or null while there is none.
 */
export function useFading<T>(ms: number): [T | null, (value: T) => void, () => void] {
  const [held, setHeld] = useState<{ value: T } | null>(null);
  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setHeld(null), ms);
    return () => clearTimeout(timer);
  }, [held, ms]);
  const show = useCallback((value: T) => setHeld({ value }), []);
  const clear = useCallback(() => setHeld(null), []);
  return [held ? held.value : null, show, clear];
}

/**
 * The key line's one message: `say` shows `text` in place of any earlier one for `KEY_LINE_MS`, `clear` takes it away
 * (a choice was made, or the card sent). `text` is null while there is none. A message may point at one of the card's
 * questions by number (`mark`), which the card shows for as long as the message stays.
 */
export function useKeyLine(): { text: string | null; mark: number | null; say: (text: string, mark?: number) => void; clear: () => void } {
  const [said, show, clear] = useFading<{ text: string; mark: number | null }>(KEY_LINE_MS);
  const say = useCallback((text: string, mark?: number) => show({ text, mark: mark ?? null }), [show]);
  return { text: said?.text ?? null, mark: said?.mark ?? null, say, clear };
}

/** The strip that shows `text` as a status a screen reader reads out; it stays in the page, empty and flat, so a new text is announced. */
export function KeyLine({ text }: { text: string | null }) {
  return <p className="keyline" role="status">{text}</p>;
}
