import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Town } from "../../server/types.ts";
import { closePane, openPanes, paneOf, keepKeys, typingPlace } from "./keys.ts";
import { postFor, type Failure } from "./post.ts";
import { closeNote, endKeeping, KEPT_WORDS, startsStep, stopKeeping, type Note, type Opening, type Page, type Start } from "./starts.ts";
import "./starts.css";

/** How often the starts are judged while nothing else changes, for the 30 s a session may take and a ready note stands. */
const TICK_MS = 1000;

/** What to start: the server's route and its body, and how the notes name it. `pane` is the id of the pane it starts from (`paneOf`): What next's, or a continue's ended panel. */
export type StartRequest = Pick<Start, "kind" | "byKey" | "project" | "pane" | "session" | "name"> & { path: "/sessions" | "/runs" | "/sessions/continue"; body: object };

/** What the page shows now, as the starts are judged by it. */
const pageNow = (): Page => ({ open: openPanes(), typing: typingPlace(document.activeElement) ? { pane: paneOf(document.activeElement) } : null });

/**
 * Every start of a session from this page, kept with the page and not with the pane it came from: `start` posts one and
 * gives its failure, or null once it has started, and `startsStep` decides what comes of it. The panel that opens by
 * itself, or by a note's Open, goes to `open`. `town` is the page's latest. Gives `start`, the `notes` to show in the
 * corner, their `close` and `open`, and `keeping`, the house name of the start that what is typed now goes to (null for
 * none). A reload forgets the starts; their sessions then just appear.
 */
export function useStarts(town: Town | null, open: (opening: Opening) => void) {
  // A ref and not state: a reply, a town and a tick may come before the page has drawn the last one, and each must see what the others did.
  const starts = useRef<Start[]>([]);
  const clicks = useRef(0);
  const button = useRef<Element | null>(null);
  const [keeping, setKeeping] = useState<string | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const latest = useRef({ town, open });
  latest.current = { town, open };
  const step = useCallback(() => {
    const next = startsStep(starts.current, latest.current.town, pageNow(), Date.now());
    starts.current = next.starts;
    setKeeping(next.starts.find((s) => s.kept)?.project ?? null);
    setNotes((shown) => (JSON.stringify(shown) === JSON.stringify(next.notes) ? shown : next.notes));
    if (next.closes !== undefined) closePane(next.closes);
    const { opens } = next;
    // Drawn in one go with its terminal's focus, before the next key can come: none is kept any more. A microtask, as a step may run in an effect.
    if (opens) queueMicrotask(() => flushSync(() => latest.current.open(opens)));
  }, []);
  useEffect(() => keepKeys({
    keeps: () => {
      starts.current = endKeeping(starts.current, pageNow());
      return starts.current.some((s) => s.kept);
    },
    take: (key) => void (starts.current = starts.current.map((s) => (s.kept ? { ...s, kept: [...s.kept, key] } : s))),
    drop: () => {
      starts.current = stopKeeping(starts.current);
      // After the press has closed its layer.
      queueMicrotask(step);
    },
    button: () => button.current,
  }), [step]);
  // After every render of the page: a new town, or a pane opened or closed.
  useEffect(() => {
    if (starts.current.length > 0) step();
  });
  useEffect(() => {
    const timer = setInterval(() => starts.current.length > 0 && step(), TICK_MS);
    return () => clearInterval(timer);
  }, [step]);
  const start = useCallback(async ({ path, body, ...what }: StartRequest): Promise<Failure | null> => {
    const key = ++clicks.current;
    button.current = document.activeElement;
    starts.current = [...starts.current, { ...what, key, openAtClick: openPanes().map(({ id }) => id), kept: [] }];
    step();
    const answer = await postFor(path, body, [201], "Start");
    const failure = typeof answer === "string" ? null : answer;
    const reply = typeof answer === "string" ? { id: (JSON.parse(answer) as { id: string }).id, at: Date.now() } : { reason: answer.message };
    starts.current = starts.current.map((s) => (s.key === key ? { ...s, reply } : s));
    step();
    return failure;
  }, [step]);
  const close = useCallback((key: number) => {
    starts.current = closeNote(starts.current, key);
    step();
  }, [step]);
  return { start, notes, close, open, keeping };
}

/** "Starting..." beside the button that started it, while `on`, and with `keeping` where what is typed goes: always in the page, so a screen reader hears the words come. */
export const Starting = ({ on, keeping }: { on: boolean; keeping: boolean }) => <span aria-live="polite">{on ? `Starting...${keeping ? KEPT_WORDS : ""}` : ""}</span>;

/** The notes of the page's starts, for the corner's status region (`Toasts`): never focused by themselves, and a click on one leaves the keyboard where it was. */
export const StartNotes = ({ notes, open, close }: Pick<ReturnType<typeof useStarts>, "notes" | "open" | "close">) =>
  notes.map(({ key, kind, words, opens }) => (
    <div key={key} className={`start-note ${kind}`} role="group" onMouseDown={(e) => e.preventDefault()}>
      <span>{words}</span>
      {opens && <button type="button" className="open" onClick={() => open(opens)}>Open</button>}
      <button type="button" className="close" aria-label="Close note" title="Close" onClick={() => close(key)}>✕</button>
    </div>
  ));
