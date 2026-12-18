import { lazy, Suspense, useState } from "react";
import type { EndedSession, House } from "../../server/types.ts";
import { endedWords, folderWords } from "./ended.ts";
import { LazyBoundary } from "./LazyBoundary.tsx";
import { useLayer } from "./keys.ts";
import { ageWords } from "./phase-words.ts";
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
 * next message and the Continue here button, which waits for a message. `onContinue` gets the message, from the button or
 * Cmd+Enter; Enter alone is a new line. `now` is the page's clock. The box takes no focus by itself.
 */
export function EndedPanel({ session, house, now, onClose, onContinue }: { session: EndedSession; house: House; now: number; onClose: () => void; onContinue?: (message: string) => void }) {
  const [message, setMessage] = useState("");
  const empty = message.trim() === "";
  useLayer("pane", true, onClose, session.sessionId);
  const continueHere = () => {
    if (!empty) onContinue?.(message);
  };
  return (
    <aside className="panel ended-panel" role="dialog" aria-label={`${session.name} details`}>
      <div className="column">
        <button type="button" className="close" aria-label="Close" onClick={onClose}>✕</button>
        <div className="lines">
          <h2>{session.name}</h2>
          <p>Ended in its terminal {ageWords(session.endedAt, now)}</p>
          <p>Folder: {folderWords(session.cwd, house.cwd)}</p>
          <LazyBoundary>
            <Suspense fallback={null}>
              <Letters lead={session.sessionId} stamp={String(session.letter ?? 0)} names={{ [session.sessionId]: session.name }} />
            </Suspense>
          </LazyBoundary>
          <textarea
            className="next-message"
            aria-label="Its next message"
            value={message}
            rows={4}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.metaKey) {
                e.preventDefault();
                continueHere();
              }
            }}
          />
          <div className="continue-row">
            <button type="button" disabled={empty} onClick={continueHere}>Continue here</button>
            {empty && <span className="activity">Write its next message first.</span>}
          </div>
          <p className="continue-line">Runs it again here under the same id, with your message first. Its terminal must be closed.</p>
        </div>
      </div>
    </aside>
  );
}
