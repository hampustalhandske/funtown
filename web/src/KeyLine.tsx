import { useCallback, useEffect, useState } from "react";

/** How long the key line stays once it showed, unless a choice or a send takes it first. */
export const KEY_LINE_MS = 4000;

/**
 * The key line's one message: `say` shows `text` in place of any earlier one and starts its 4 s again, `clear` takes
 * it away (a choice was made, or the card sent). `text` is null while there is none. A message may point at one of
 * the card's questions by number (`mark`), which the card shows for as long as the message stays.
 */
export function useKeyLine(): { text: string | null; mark: number | null; say: (text: string, mark?: number) => void; clear: () => void } {
  const [said, setSaid] = useState<{ text: string; mark: number | null } | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), KEY_LINE_MS);
    return () => clearTimeout(timer);
  }, [said]);
  const say = useCallback((text: string, mark?: number) => setSaid({ text, mark: mark ?? null }), []);
  const clear = useCallback(() => setSaid(null), []);
  return { text: said?.text ?? null, mark: said?.mark ?? null, say, clear };
}

/** The strip that shows `text` as a status a screen reader reads out; it stays in the page, empty and flat, so a new text is announced. */
export function KeyLine({ text }: { text: string | null }) {
  return <p className="keyline" role="status">{text}</p>;
}
