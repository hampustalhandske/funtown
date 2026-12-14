import { useId, useRef, useState } from "react";
import { funtownToken } from "./token.ts";

/**
 * Asks the server to turn the terminal-only mark of session `session` on or off (`POST /sessions/terminal-only`). Gives
 * null once it did (204), else the words to show: the server's own text, "Terminal-only failed (status)." when it gave
 * none, or "Couldn't reach Funtown.".
 */
async function mark(session: string, on: boolean): Promise<string | null> {
  try {
    const reply = await fetch("/sessions/terminal-only", {
      method: "POST",
      headers: { "content-type": "application/json", "x-funtown-token": funtownToken() },
      body: JSON.stringify({ session, on }),
    });
    if (reply.status === 204) return null;
    return (await reply.text()) || `Terminal-only failed (${reply.status}).`;
  } catch {
    return "Couldn't reach Funtown.";
  }
}

/**
 * The Terminal-only button of terminal session `session`: pressed when the State says it is marked (`on`), never because
 * of a click, which only asks the server for the opposite. A click while one is posting does nothing, and the button is
 * not disabled then (a disabled button drops the focus). A refusal shows beside it until the next click. It is a button
 * and not a checkbox because Space walks the urgency list everywhere on the page.
 */
export function TerminalOnlyButton({ session, on }: { session: string; on: boolean }) {
  const [error, setError] = useState<string | null>(null);
  // A ref, so two clicks in one tick can't both pass.
  const posting = useRef(false);
  const words = useId();
  async function click() {
    if (posting.current) return;
    posting.current = true;
    setError(null);
    setError(await mark(session, !on));
    posting.current = false;
  }
  return (
    <span className="term-only">
      <button type="button" aria-pressed={on} aria-describedby={words} onClick={() => void click()}>Terminal-only</button>
      <small id={words}>its asks stay in its terminal</small>
      {error && <span role="alert" className="error">{error}</span>}
    </span>
  );
}
