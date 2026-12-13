import { useState } from "react";
import type { Lead } from "../../server/types.ts";
import { jump } from "./jump.ts";

/** Where a terminal session also waits, as the State gives it for a terminal lead: the app, and whether Jump finds its tab; null for an app Funtown doesn't know. */
export type Terminal = NonNullable<Lead["terminal"]> | null;

/** What a sentence calls a session's terminal: its app, or "the terminal" for one Funtown doesn't know; undefined for a session with none (a lead, a run, the Queen). */
export const terminalName = (terminal: Terminal | undefined) => (terminal === undefined ? undefined : (terminal?.app ?? "the terminal"));

/**
 * The three forms of the line, by what `terminal` says: the words after "Also waiting in" and the button's label (none
 * when Jump can't go anywhere). This is the one place the page words them.
 */
function wordsOf(terminal: Terminal, folder: string): { where: string; button?: string } {
  if (!terminal) return { where: `a terminal (${folder})` };
  if (terminal.tab) return { where: `${terminal.app}, the tab in ${folder}`, button: "Go to its tab" };
  return { where: `${terminal.app} (${folder})`, button: `Open ${terminal.app}` };
}

/**
 * The quiet line under a card's "who" for a terminal session: its ask also waits in a terminal, with the app and the
 * session's `folder`, and a button that jumps to it (`lead` is the session's id, a subagent's card posts its lead's).
 * A refusal shows under the line. `hideButton` takes the button away in place, so the line keeps its height.
 */
export function TerminalLine({ terminal, folder, lead, hideButton = false }: { terminal: Terminal; folder: string; lead: string; hideButton?: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { where, button } = wordsOf(terminal, folder);
  async function go() {
    setError(null);
    setPending(true);
    setError(await jump(lead));
    setPending(false);
  }
  return (
    <div className="term-line">
      <p>
        <span className="term-mark" aria-hidden="true">{">_"}</span> <span className="term-words">Also waiting in {where}</span>
        {button && (
          <button type="button" className={`term-jump${hideButton ? " gone" : ""}`} disabled={pending} onClick={() => void go()}>{button}</button>
        )}
      </p>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
