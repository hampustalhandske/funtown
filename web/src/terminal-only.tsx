import { useId, useRef, useState } from "react";
import { post } from "./post.ts";

/**
 * The Terminal-only button of terminal session `session`: pressed when the State says it is marked (`on`), never because
 * of a click, which only asks the server for the opposite (`POST /sessions/terminal-only`). Its small words say what it
 * does, or once pressed what it did. While one is posting the button is faded and busy and a click does nothing; it is
 * not disabled then (a disabled button drops the focus). A refusal shows beside it until the next click. It is a button
 * and not a checkbox because Space walks the urgency list everywhere on the page.
 */
export function TerminalOnlyButton({ session, on }: { session: string; on: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A ref too, so two clicks in one tick can't both pass.
  const posting = useRef(false);
  const words = useId();
  async function click() {
    if (posting.current) return;
    posting.current = true;
    setBusy(true);
    setError(null);
    setError((await post("/sessions/terminal-only", { session, on: !on }, [204], "Terminal-only"))?.message ?? null);
    posting.current = false;
    setBusy(false);
  }
  return (
    <span className="term-only">
      <button type="button" aria-pressed={on} aria-busy={busy} aria-describedby={words} onClick={() => void click()}>Terminal-only</button>
      <small id={words}>{on ? "its asks stay in its terminal" : "keep its asks in its terminal"}</small>
      {error && <span role="alert" className="error">{error}</span>}
    </span>
  );
}
