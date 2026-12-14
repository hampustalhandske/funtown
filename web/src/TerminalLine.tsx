import type { Lead } from "../../server/types.ts";
import { useJump } from "./jump.ts";
import { TerminalOnlyButton } from "./terminal-only.tsx";

/** Where a terminal session also waits, as the State gives it for a terminal lead: the app, and whether it should have a tab Jump can go to; null for an app Funtown doesn't know. */
export type Terminal = NonNullable<Lead["terminal"]> | null;

/** What a sentence calls a session's terminal: its app, or "the terminal" for one Funtown doesn't know; undefined for a session with none (a lead, a run, the Queen). */
export const terminalName = (terminal: Terminal | undefined) => (terminal === undefined ? undefined : (terminal?.app ?? "the terminal"));

/**
 * The three forms of the line, by what `terminal` says: the words after "Also waiting in" (see `TerminalLine` for its other starts) and the button's label (none
 * when Jump can't go anywhere). This is the one place the page words them.
 */
function wordsOf(terminal: Terminal, folder: string): { where: string; button?: string } {
  if (!terminal) return { where: `a terminal (${folder})` };
  if (terminal.tab) return { where: `${terminal.app}, the tab in ${folder}`, button: "Go to its tab" };
  return { where: `${terminal.app} (${folder})`, button: `Open ${terminal.app}` };
}

/**
 * The quiet line under a card's "who" for a terminal session: its ask also waits in a terminal, with the app and the
 * session's `folder`, a button that jumps to it (`lead` is the session's id, a subagent's card posts its lead's) and, at
 * its end, the Terminal-only button, pressed when the State has the session `terminalOnly`, also when the app is unknown.
 * With `left` the mark closed the card, so its ask waits in the terminal alone. With `subagent` the line only says where the
 * session is: Claude Code shows a background subagent's dialog there only once Funtown lets the hold go. A refusal of the jump shows under the line. `hideButton` takes both buttons away in place, so the line keeps its height.
 */
export function TerminalLine({ terminal, folder, lead, terminalOnly, left = false, subagent = false, hideButton = false }: { terminal: Terminal; folder: string; lead: string; terminalOnly: boolean; left?: boolean; subagent?: boolean; hideButton?: boolean }) {
  const { error, pending, go } = useJump(lead);
  const { where, button } = wordsOf(terminal, folder);
  return (
    <div className="term-line">
      <p>
        <span>
          <span className="term-mark" aria-hidden="true">{">_"}</span> <span className="term-words">{left ? "Waiting" : subagent ? "Its session is" : "Also waiting"} in {where}</span>
        </span>
        {button && (
          <button type="button" className={`term-jump${hideButton ? " gone" : ""}`} disabled={pending} onClick={() => void go()}>{button}</button>
        )}
        <span className={hideButton ? "gone" : undefined}><TerminalOnlyButton session={lead} on={terminalOnly} /></span>
      </p>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
