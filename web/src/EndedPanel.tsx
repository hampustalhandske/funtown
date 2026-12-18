import { lazy, Suspense, useRef, useState } from "react";
import type { EndedSession, House } from "../../server/types.ts";
import { endedWords, folderWords } from "./ended.ts";
import { LazyBoundary } from "./LazyBoundary.tsx";
import { byKeyboard, paneOf, useLayer } from "./keys.ts";
import type { Failure } from "./post.ts";
import { Starting, type StartRequest } from "./Starts.tsx";
import "./ended.css";

// Only the letters' Markdown renderer is lazy, as on the panel of a lead.
const Letters = lazy(() => import("./Letters.tsx").then((m) => ({ default: m.Letters })));

/** The live terminal panel's line: how to bring its session here, which is by exiting it. Never `/bg`, which would give it a new id. */
export function ExitLine() {
  return <p className="exit-line">To bring it here: type /exit in its terminal, then Continue here keeps its id and letters.</p>;
}

/** The plain list's greyed row for an ended session: its name and how long ago it ended. `onOpen` opens its panel. */
export function EndedRow({ session, now, onOpen }: { session: EndedSession; now: number; onOpen: () => void }) {
  return (
    <li className="lead">
      <button type="button" className="character ended quiet" onClick={onOpen}>
        <span className="avatar" aria-hidden="true">🧑‍💻</span>
        <span className="body"><span className="line">{`${session.name} · ${endedWords(session, now)}`}</span></span>
      </button>
    </li>
  );
}

/**
 * The panel of an ended terminal session of `house`: its name, when it ended and its folder, its newest letter, a box for its
 * next message and the Continue here button, which waits for a message. The button, or Cmd+Enter in the box (Enter alone is a
 * new line), posts `POST /sessions/continue` through `start`, the page's starts: "Starting..." beside the button (with
 * `keeping`, that what is typed goes to the lead) and no second press until it fails, when the server's words show here, the
 * message kept and the keyboard on the button. Once its lead is listed the page puts the lead's panel in its place.
 * `now` is the page's clock. The box takes no focus by itself.
 */
export function EndedPanel({ session, house, now, start, keeping, onClose }: { session: EndedSession; house: House; now: number; start: (what: StartRequest) => Promise<Failure | null>; keeping: boolean; onClose: () => void }) {
  const [message, setMessage] = useState("");
  // Set from the press until it fails: after a 201 the panel stays up, starting, until the lead takes its place.
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const empty = message.trim() === "";
  const ended = endedWords(session, now);
  const box = useLayer("pane", true, onClose, session.sessionId);
  async function continueHere(byKey: boolean) {
    if (empty || pending) return;
    // Out of the box: what is typed after Cmd+Enter is the lead's, and Enter on the button tries again after a failure.
    if (byKey) button.current?.focus();
    setFailed(null);
    setPending(true);
    const failure = await start({
      kind: "continue", byKey, project: house.project, session: session.sessionId, name: session.name, pane: paneOf(box.current),
      path: "/sessions/continue", body: { session: session.sessionId, message },
    });
    if (!failure) return;
    setFailed(failure.message);
    setPending(false);
  }
  return (
    <aside ref={box} className="panel ended-panel" role="dialog" aria-label={`${session.name} details`}>
      <div className="column">
        <button type="button" className="close" aria-label="Close" onClick={onClose}>✕</button>
        <div className="lines">
          <h2>{session.name}</h2>
          <p>{ended[0].toUpperCase() + ended.slice(1)}</p>
          <p>Folder: {folderWords(session.cwd, house.cwd)}</p>
          <LazyBoundary>
            <Suspense fallback={null}>
              <Letters lead={session.sessionId} stamp={String(session.letter ?? 0)} names={{ [session.sessionId]: session.name }} />
            </Suspense>
          </LazyBoundary>
          <label className="next-message-label">
            Its next message
            <textarea
              className="next-message"
              value={message}
              rows={4}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.metaKey) {
                  e.preventDefault();
                  void continueHere(true);
                }
              }}
            />
          </label>
          <div className="continue-row">
            {/* not `disabled` while it posts, which would drop the keyboard focus */}
            <button type="button" ref={button} disabled={empty && !pending} aria-disabled={pending || undefined} aria-busy={pending || undefined} onClick={(e) => void continueHere(byKeyboard(e))}>Continue here</button>
            <Starting on={pending} keeping={keeping} />
            {empty && !pending && <span className="activity">Write its next message first.</span>}
          </div>
          {failed && <p role="alert" className="error">{failed}</p>}
          <p className="continue-line">Runs it again here under the same id, with your message first. Its terminal must be closed.</p>
        </div>
      </div>
    </aside>
  );
}
