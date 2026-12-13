import { useCallback, useState } from "react";
import type { Card, Closed } from "../../server/types.ts";

/** A card a pane showed open that something else then closed: the card as it last was, and the State's entry for it. */
export type Kept = { card: Card; closed: Closed };

/**
 * The cards a pane keeps on screen after something else closed them. `open` is the pane's open cards, `closed` the
 * State's list; a card that was in `open` and now is not, with an entry in `closed` in the same State, is kept (with the
 * entry itself, so it stays past the server's 60 s). A card that leaves with no entry is not kept. A kept card is let go
 * when it is open again, and when an open card of the pane opened after it closed (`at` later than the entry's) takes
 * its place; an open card from before the close leaves it where it is. A card of `answered` (the ids this pane sent an
 * answer for) is not kept either: its own "Sent" note stands for it. Gives the kept cards and `drop(id)`, which forgets one.
 */
export function useKeptCards(open: Card[], closed: Closed[] | undefined, answered: string[]): [Kept[], (id: string) => void] {
  // The open cards as last rendered, to see which left; both set while rendering, so no frame shows a card twice.
  const [seen, setSeen] = useState(open);
  const [kept, setKept] = useState<Kept[]>([]);
  const changed = open.length !== seen.length || open.some((card, i) => card !== seen[i]);
  const back = kept.some((k) => open.some((card) => card.id === k.card.id));
  if (changed || back) {
    setSeen(open);
    const left = seen.flatMap((card) => {
      const entry = closed?.find((c) => c.card === card.id);
      return entry && !open.some((o) => o.id === card.id) && !answered.includes(card.id) ? [{ card, closed: entry }] : [];
    });
    setKept([...kept, ...left].filter((k) => !open.some((card) => card.id === k.card.id || card.at > k.closed.at)));
  }
  const drop = useCallback((id: string) => setKept((all) => all.filter((k) => k.card.id !== id)), []);
  return [kept, drop];
}
