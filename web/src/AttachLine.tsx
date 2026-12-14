import { useEffect, useRef, useState } from "react";
import "./attach-line.css";

/** How long the button says "Copied" before it says "Copy" again. */
const COPIED_MS = 2000;

/** What the line says when the clipboard didn't take the command: the command is selected, so the keyboard can copy it. */
const COPY_FAILED = "Couldn't copy. It's selected: press Cmd+C.";

/** The width rule, always shown at the end of the hint (measured on Claude Code 2.1.346). */
const WIDTH_RULE = "The session takes the size of the terminal that opened or was resized last. If yours gets too narrow, resize it. If the one here looks wrong, close this panel and open it again.";

/** The command's name the server put in the page as `<meta name="funtown-attach-name">`: the word the user gave it, else `claude`. */
function attachName(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="funtown-attach-name"]')?.content || "claude";
}

/**
 * The line on a background session's panel that says how to open the same session in the user's own terminal: its title,
 * the command `<name> attach <shortId>` as plain selectable text with a Copy button, and a hint with how to leave and the
 * width rule. Copy puts exactly the command on the clipboard (no line end, so a paste never runs by itself) and says
 * "Copied" for 2 s, also to a screen reader; when the page has no clipboard or it refuses, it selects the command and
 * says so, so the button never does nothing.
 */
export function AttachLine({ shortId }: { shortId: string }) {
  const command = `${attachName()} attach ${shortId}`;
  const code = useRef<HTMLElement>(null);
  const [said, setSaid] = useState<"copied" | "failed" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Selects the command's text, so Cmd+C copies it. */
  function select() {
    const selection = window.getSelection();
    if (!selection || !code.current) return;
    const range = document.createRange();
    range.selectNodeContents(code.current);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  async function copy() {
    clearTimeout(timer.current);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(command);
    } catch {
      select();
      setSaid("failed");
      return;
    }
    setSaid("copied");
    timer.current = setTimeout(() => setSaid(null), COPIED_MS);
  }

  return (
    <section className="attach-line" aria-label="Also in your own terminal">
      <h3>Also in your own terminal</h3>
      <div className="attach-row">
        <code ref={code}>{command}</code>
        <button type="button" onClick={() => void copy()}>{said === "copied" ? "Copied" : "Copy"}</button>
      </div>
      {/* always in the page, empty until it speaks, so a screen reader announces what appears in it */}
      <p className={said === "failed" ? "attach-failed" : "attach-copied"} role="status">{said === "copied" ? "Copied" : said === "failed" ? COPY_FAILED : ""}</p>
      <p className="attach-hint">Run this to open the same session there. Ctrl+Z leaves (/exit doesn't); the session keeps running. {WIDTH_RULE}</p>
    </section>
  );
}
