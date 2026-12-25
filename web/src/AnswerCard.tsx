import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ElementType, type KeyboardEvent, type ReactNode } from "react";
import { PLAN_LABELS, planTop } from "../../server/brief-parts.ts";
import type { Card, Character, Closed, House, Lead, Restorable } from "../../server/types.ts";
import { askOf, closedFoot, goalOf, isHeavy, pickLines, SEVERITY, shownLabel, stakesOf, topicOf, unsentWords, wordsOf } from "./brief.ts";
import { KeyLine, useFading, useKeyLine } from "./KeyLine.tsx";
import { inTextBox, useArmed, useKey, useTyping, useUndo } from "./keys.ts";
import { useNow, waited } from "./needs.tsx";
import { TerminalLine, terminalName, type Terminal } from "./TerminalLine.tsx";
import { LazyBoundary } from "./LazyBoundary.tsx";
import { funtownToken } from "./token.ts";
import "./card.css";

// The Queen's letters are Markdown, so their renderer stays out of the first page load, as it does for the letters.
export const LetterById = lazy(() => import("./Letters.tsx").then((m) => ({ default: m.LetterById })));

type Option = { label: string; description?: string };
type Question = { question: string; header?: string; multiSelect?: boolean; options?: Option[] };

/** Where Approve lands the session, by the plan card's `restores`; with none, or one this page doesn't know, Claude Code goes to manual. */
const LANDING = new Map(Object.entries({
  default: "back to manual",
  auto: "back to auto",
  acceptEdits: "back to accept edits",
  dontAsk: "back to don't ask",
} satisfies Record<Restorable, string>));

/** A plan's two answers, the first being the agent's pick (it proposed the plan). */
const PLAN_OPTIONS: Option[] = [
  { label: PLAN_LABELS[0], description: "The agent leaves plan mode and starts editing." },
  { label: PLAN_LABELS[1], description: "Your note goes back; nothing is edited." },
];

/** What the key line says when Enter or a number key won't act, by the reason (the rest are built from the card's questions). */
const KEY_SAYS = {
  moment: "One moment: Enter sends a second after the card shows.",
  heavy: "High stakes: Enter doesn't send this card. Click the Send button.",
  permission: "A permission is answered by a click: Allow or Deny.",
  plan: "A plan has two answers: 1 Approve, 2 Keep planning.",
} as const;

/** What the key line says when the card comes to take the keys while a text box in its pane has the keyboard. */
const BOX_HAS_KEYS = "The keyboard is in the text box. Esc gives the card its keys.";

/** What Q says when it won't ask the Queen. */
const Q_SAYS = {
  moment: "One moment: Q asks a second after the card shows.",
  off: "The Queen's word is off for this card.",
  busy: "The Queen is already on it.",
  ready: "Her word is on the card.",
} as const;

/** How long the Send button rings after a refused Enter on a heavy card. */
const RING_MS = 1000;

/** 1 to 4 choose the option of that number: a tile shows its keycap up to this many. */
const NUMBER_KEYS = 4;

/**
 * The facts Funtown adds to a card: who asks (the lead, or its subagent and the lead it works under), the project and its
 * phase file, and, for a terminal session, where the ask also waits (`alsoIn`, absent for a session with no terminal, which
 * gets no terminal line): its `terminal` (null for an app Funtown doesn't know) and its `folder`, the last part of the
 * session's own cwd, and whether its lead is `terminalOnly` in the State.
 */
export type Facts = { asker: Character; under?: string; project: string; phase?: House["phase"]; alsoIn?: { terminal: Terminal; folder: string; terminalOnly: boolean } };

/** Why a POST about a card failed: the text to show, and the HTTP status (0 when no reply came, so the server may have taken it). */
type Failed = { message: string; status: number };

/**
 * POSTs `body` about `card` to `path` with the page token; gives null once the server took it (204), else the failure,
 * with the text `refused` has for the status, else `failed` with the status.
 */
async function postCard(path: string, card: Card, body: object, refused: Record<number, string>, failed: string): Promise<Failed | null> {
  try {
    const reply = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-funtown-token": funtownToken() },
      body: JSON.stringify({ card: card.id, ...body }),
    });
    if (reply.status === 204) return null;
    return { message: refused[reply.status] ?? `${failed} (${reply.status}).`, status: reply.status };
  } catch {
    return { message: "Couldn't reach Funtown.", status: 0 };
  }
}

/** What a 404 says. */
const CLOSED = "This request is already closed.";
/** Sends one answer for `card`; gives the failure, or null once the server took it. */
const answer = (card: Card, body: object) => postCard("/answer", card, body, { 404: CLOSED }, "Answer failed");
/** Asks the steward for her word on `card`; gives the failure, or null once the server took it. */
const askWord = (card: Card) =>
  postCard("/word", card, {}, { 404: CLOSED, 409: "The Queen's word is off, or this is her own card." }, "Couldn't ask the Queen");

/** Where her word is while it is on its way, in the user's words: the title and the line under it. */
const QUEEN_WAITING = {
  asking: { title: "Asking the Queen...", line: undefined },
  starting: { title: "The Queen is coming", line: "Starting her session. Your card is first." },
  busy: { title: "The Queen is busy", line: "Your card is next." },
  queued: { title: "Queued for the Queen", line: "Your card is first." },
  writing: { title: "The Queen is writing", line: "Usually under a minute." },
} as const;

/** Her letter `id` of the steward `lead`, as she wrote it. */
const Reply = ({ lead, id }: { lead: string; id: string }) => (
  <LazyBoundary>
    <Suspense fallback={null}>
      <LetterById lead={lead} id={id} className="q-word" />
    </Suspense>
  </LazyBoundary>
);

/**
 * The Queen's slot on a card: the button to ask her, or where her word is, or the word itself (fetched by its letter
 * id, as written). `asking` is the undo window of an ask; `steward` is her listed session, which tells "starting" (none
 * yet) from "busy" (a queued word waits behind her work) and "queued" (she is listed and not working). A ready word
 * says where her picks are marked (the tiles wear them) and for which question they are no option; a failed word that
 * came back with her reply, an incomplete one, shows it as she wrote it.
 */
function QueenSlot({ word, asking, steward, error, posting, cap, onAsk }: {
  word: NonNullable<Card["word"]>; asking: boolean; steward?: Lead; error: string | null; posting: boolean; cap: boolean; onAsk: () => void;
}) {
  const state = asking ? "asking" : word.state === "queued" ? (!steward ? "starting" : steward.stage === "working" ? "busy" : "queued") : word.state;
  const waiting = state in QUEEN_WAITING ? QUEEN_WAITING[state as keyof typeof QUEEN_WAITING] : undefined;
  const ask = (text: string) => (
    <button type="button" className="q-btn" disabled={posting} onClick={onAsk}>
      {text}
      {cap && <kbd aria-hidden="true">Q</kbd>}
    </button>
  );
  return (
    <section className={`queen ${state}`} aria-label="The Queen">
      {waiting && (
        <>
          <p className="q-title" role="status">
            <span className="q-spin" aria-hidden="true" />
            {waiting.title}
            {asking && <small> <kbd>Esc</kbd> to undo</small>}
          </p>
          {waiting.line && <p className="q-line">{waiting.line}</p>}
        </>
      )}
      {state === "idle" && (
        <>
          {ask("Ask the Queen")}
          <p className="q-line">Her second opinion, when you ask.</p>
        </>
      )}
      {state === "ready" && (
        <>
          <p className="q-title">The Queen's word</p>
          {steward && word.letter ? <Reply lead={steward.id} id={word.letter} /> : <p className="q-line">Her session has gone, so her word can't be shown.</p>}
          {pickLines(word.picks).map((line) => <p key={line} className="q-line">{line}</p>)}
        </>
      )}
      {state === "failed" && (
        <>
          <p className="q-title">{word.letter ? "The Queen's answer came back incomplete" : "No answer from the Queen"}</p>
          {word.reason && <p className="q-line">{word.reason}</p>}
          {steward && word.letter && <Reply lead={steward.id} id={word.letter} />}
          {ask("Ask again")}
        </>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}

/** `children` in an `as` element cut at `lines` lines, with a "more" after it that opens the rest in place; uncut without `lines`. */
function Clamp({ as: El, className, lines, id, children }: { as: ElementType; className: string; lines?: number; id?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !lines) return;
    const measure = () => setOver(el.scrollHeight > el.clientHeight + 1);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [lines]);
  if (!lines) return <El className={className} id={id}>{children}</El>;
  return (
    <>
      <El ref={ref} id={id} className={`${className} clamp${open ? " open" : ""}`} style={{ "--lines": lines } as CSSProperties}>
        {children}
      </El>
      {(over || open) && (
        // Inside a tile's label, so the press must not also choose the option.
        <button type="button" className="more" aria-expanded={open} onClick={(e) => { e.preventDefault(); setOpen(!open); }}>
          {open ? "less" : "more"}
        </button>
      )}
    </>
  );
}

/**
 * One question's options as tiles: label, then where it leads (cut at `cut` lines when given); the agent's pick wears a
 * green ribbon at the top right and the options the Queen's word picked (`queen`, indexes) a purple one at the top left,
 * which a screen reader gets as "The Queen's pick" in the tile's description; on a tile too narrow for both in full they
 * read "Queen" and "Agent" (card.css). A ribbon never chooses a tile. With
 * `numbered`, the first four carry their number key's keycap; `off` turns the tiles off.
 */
function Tiles({ options, pick, queen, chosen, multi, cut, numbered = false, off = false, onToggle }: {
  options: Option[]; pick: number | null; queen?: number[] | null; chosen: string[]; multi: boolean; cut?: number; numbered?: boolean; off?: boolean; onToggle: (label: string) => void;
}) {
  const id = useId();
  return (
    <div className="tiles" style={{ "--n": options.length } as CSSProperties}>
      {options.map((option, i) => (
        <label key={option.label} className={`tile${chosen.includes(option.label) ? " on" : ""}`}>
          <input
            type={multi ? "checkbox" : "radio"}
            name={id}
            aria-label={shownLabel(option.label)}
            aria-describedby={[option.description && `${id}-${i}`, queen?.includes(i) && `${id}-q${i}`].filter(Boolean).join(" ") || undefined}
            checked={chosen.includes(option.label)}
            disabled={off}
            onChange={() => onToggle(option.label)}
          />
          {queen?.includes(i) && (
            <>
              <span className="ribbon queens" aria-hidden="true">Queen<span className="ribbon-tail">'s pick</span></span>
              <span hidden id={`${id}-q${i}`}>The Queen's pick</span>
            </>
          )}
          {pick === i && <span className="ribbon">Agent<span className="ribbon-tail">'s pick</span></span>}
          <span className="lab">
            {numbered && i < NUMBER_KEYS && <kbd aria-hidden="true">{i + 1}</kbd>}
            {shownLabel(option.label)}
          </span>
          {option.description && <Clamp as="span" className="desc" id={`${id}-${i}`} lines={cut}>{option.description}</Clamp>}
        </label>
      ))}
    </div>
  );
}

/** How long "Sent. The agent goes on." stays where a card was, once the server's state has taken the card away. */
export const SENT_NOTE_MS = 3000;

/** What a card says once its answer was taken; for a terminal session's own ask (`terminal`, null for an app Funtown doesn't know; absent for a subagent's, whose dialog never showed there) also that the dialog there closes by itself. */
function SentWords({ terminal }: { terminal?: Terminal }) {
  const where = terminalName(terminal);
  return <p className="sent" role="status">Sent. The agent goes on.{where && <> <small>Its dialog in {where} closes by itself; nothing to do there.</small></>}</p>;
}

/**
 * `SentWords` in the place of a card that is already gone from the state, for `SENT_NOTE_MS`, then it
 * calls `onDone`. The server takes the card away as it takes the answer, often before the card could say it itself.
 */
export function SentNote({ terminal, onDone }: { terminal?: Terminal; onDone: () => void }) {
  // The latest `onDone`, so a new function on each render does not restart the timer.
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(), SENT_NOTE_MS);
    return () => clearTimeout(timer);
  }, []);
  return <div className="answer-card"><SentWords terminal={terminal} /></div>;
}

/**
 * One held ask as its decision brief: who asks and how heavy it is, the ask, its options as tiles, the Queen's slot
 * (when her word is on) and the foot, whose Send button answers it. The keycaps show only while the card gets the keys: no
 * typing place has the keyboard and nothing typed is kept for a starting lead (`keeping`). `onLetter` opens the asker's newest letter and
 * `steward` is the Queen's listed session. With `keys` (the only card in an open pane) it also takes Enter, 1 to 4, Q
 * and D, and a key that won't act says why on the key line; when it comes to be that card while a text box in the pane has
 * the keyboard, the line says that Esc gives the card its keys.
 *
 * With `closed` (the State's entry for a card something else closed, given by a pane that keeps the card on screen) the
 * card is dimmed and answers nothing: its foot says who answered, with Next ask (`onNext`, absent when nothing else waits)
 * and Close (`onClose`), its tiles are off, its text boxes read-only, Enter, 1 to 4 and Q are not registered, and an undo
 * window is cancelled. An answer this card sent and is still waiting on (or has had taken) is not turned into "another
 * Funtown page": the reply decides, and when none came the foot says "Answered in Funtown.", as the answer taken may be this
 * card's. When the close cancelled the window of an answer, or the reply was a 404, the foot is yellow and says that the
 * answer was not sent.
 */
export function AnswerCard({ card, facts, closed, keys = false, keeping = false, steward, onLetter, onSent, onNext, onClose }: {
  card: Card; facts: Facts; closed?: Closed; keys?: boolean; keeping?: boolean; steward?: Lead; onLetter?: () => void; onSent?: (card: Card) => void; onNext?: () => void; onClose?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  // `late`: the last answer found the card closed already (a 404). `unheard`: a send ended with no reply, so an answer
  // Funtown took may be this card's.
  const [late, setLate] = useState(false);
  const [unheard, setUnheard] = useState(false);
  const [raw, setRaw] = useState(false);
  const [approve, setApprove] = useState(true);
  const [note, setNote] = useState("");
  const questions = Array.isArray(card.input.questions) ? (card.input.questions as Question[]) : [];
  const [chosen, setChosen] = useState<string[][]>(() =>
    questions.map((q, i) => {
      const pick = card.questions?.[i]?.pick;
      const option = pick == null ? undefined : q.options?.[pick];
      return option ? [option.label] : [];
    }),
  );
  /** Closed by something else, and no answer of this card's own on its way or taken: the closed foot shows. */
  const done = closed !== undefined && !pending && !sent;
  // A card that comes back open starts clean: what became of a send from before it came back is no longer true.
  const [wasDone, setWasDone] = useState(done);
  if (wasDone !== done) {
    setWasDone(done);
    if (!done) {
      setError(null);
      setLate(false);
      setUnheard(false);
    }
  }
  const [typed, setTyped] = useState<string[]>(() => questions.map(() => ""));
  // The current question (several questions only): where 1 to 4 choose. It starts at the first with nothing chosen.
  const [current, setCurrent] = useState(() => Math.max(0, chosen.findIndex((c) => c.length === 0)));
  const fieldsets = useRef<(HTMLFieldSetElement | null)[]>([]);
  const now = useNow(15_000);
  const keyLine = useKeyLine();
  const root = useRef<HTMLDivElement>(null);
  const taking = keys && !done;
  const { say } = keyLine;
  useEffect(() => {
    const at = document.activeElement;
    if (taking && inTextBox(at) && root.current?.closest("[role=dialog]")?.contains(at)) say(BOX_HAS_KEYS);
  }, [taking, say]);
  async function send(body: object) {
    keyLine.clear();
    setError(null);
    setPending(true);
    const failed = await answer(card, body);
    // Once answered, the card says so and offers no button until the next state removes it.
    setError(failed?.message ?? null);
    setLate(failed?.status === 404);
    if (failed?.status === 0) setUnheard(true);
    setPending(false);
    setSent(!failed);
    // Told even when the server's next state already took the card off the page, so its place can still say "Sent".
    if (!failed) onSent?.(card);
  }
  const { level, reason } = card.severity;
  const sev = SEVERITY[level];
  const heavy = isHeavy(level);
  // A heavy card shows everything uncut; a light one cuts long text at 3 lines.
  const cut = heavy ? undefined : 3;
  const goal = goalOf(facts.phase);
  const { asker, under, project } = facts;
  const plan = typeof card.input.plan === "string" ? card.input.plan : "";
  const top = planTop(plan).map((t) => t.line);
  const command = card.kind === "permission" && typeof card.input.command === "string" ? card.input.command : undefined;

  const valueOf = (i: number) => typed[i].trim() || chosen[i].join(", ");
  const complete = questions.every((_, i) => valueOf(i) !== "");
  /** The question's answer as the card shows it: the typed text, else the chosen labels without " (Recommended)". */
  const shownOf = (i: number) => typed[i].trim() || chosen[i].map(shownLabel).join(", ");
  const left = questions.filter((_, i) => valueOf(i) === "").length;
  /** A question's topic, else its number; `capital` starts it with a capital, for the start of a sentence or a list. */
  const nameOf = (i: number, capital = false) => {
    const name = topicOf(questions[i]?.header) || `question ${i + 1}`;
    return capital ? `${name[0].toUpperCase()}${name.slice(1)}` : name;
  };
  /** Scrolls question `i` of several to the top of the pane's lines, so a key never answers a question out of sight. */
  const reveal = (i: number) => questions.length > 1 && fieldsets.current[i]?.scrollIntoView({ block: "start" });
  /**
   * Says which question has no answer (the first one, by its topic, else its number), after `before` when given, makes
   * it current and scrolls to it, in the pane's lines too. With `mark` its heading also turns red while the line shows.
   */
  function sayMissing(mark: boolean, before = "") {
    const first = questions.findIndex((_, i) => valueOf(i) === "");
    setCurrent(first);
    keyLine.say(before + (questions.length === 1 ? "Choose an answer first." : `${left} left: choose an answer for ${nameOf(first)} first.`), mark ? first : undefined);
    reveal(first);
  }
  /** A choice in question `i`; by key (`byKey`) it also scrolls to the question the keys go to next. */
  function toggle(i: number, label: string, byKey = false) {
    keyLine.clear();
    const multi = !!questions[i].multiSelect;
    const was = chosen[i];
    const next = multi ? (was.includes(label) ? was.filter((l) => l !== label) : [...was, label]) : [label];
    setChosen(chosen.map((c, j) => (j === i ? next : c)));
    // A single choice hands the keys on: to the next question with no answer after this one, wrapping, and with none
    // to the question after this one, staying on the last.
    const gap = (j: number) => j !== i && valueOf(j) === "";
    const after = () => [...questions.keys()].map((k) => (i + 1 + k) % questions.length).find(gap) ?? Math.min(i + 1, questions.length - 1);
    const to = multi ? current : after();
    if (!multi) setCurrent(to);
    if (byKey) reveal(to);
  }
  // What the Send button sends, and its words (also the undo window's); a permission has no one act, so no key answers it.
  const act =
    card.kind === "question"
      ? { body: { decision: "allow", answers: Object.fromEntries(questions.map((q, i) => [q.question, valueOf(i)])) }, words: questions.length > 1 ? `${questions.length} answers` : questions.length ? shownOf(0) : "" }
    : card.kind === "plan" ? { body: approve ? { decision: "allow" } : { decision: "deny", feedback: note.trim() || undefined }, words: approve ? `Approve plan, ${LANDING.get(card.restores ?? "") ?? "then manual"}` : "Keep planning" }
    : null;
  /** The Send button's label: "Send", with what it sends when something is chosen; a plan names its answer, and Approve the mode the session lands in. */
  const sendWords = !act ? null : card.kind === "plan" ? act.words : act.words ? `Send${questions.length > 1 ? " " : ": "}${act.words}` : "Send";
  const [waiting, startUndo, cancelled] = useUndo((what: NonNullable<typeof act>) => void send(what.body), !done);
  const [wordError, setWordError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  async function ask() {
    setWordError(null);
    setPosting(true);
    setWordError((await askWord(card))?.message ?? null);
    setPosting(false);
  }
  const [asking, startAsk] = useUndo<"ask">(() => void ask(), !done);
  const live = !pending && !sent && waiting === null;
  const open = live && asking === null;
  // The arm second has passed (restarted by a text box, the terminal or the window coming back; it runs on through an
  // ask's undo window). Enter reaches the card whenever it takes keys and is open: armed (ADR 0004: a low or medium
  // question with a choice in every question, or a medium plan, alone in its pane and settled) it sends after the
  // undo window, else it says why.
  const settled = useArmed(keys) && live;
  const armed = settled && open && act !== null && !heavy && complete;
  const [ringing, ring] = useFading<true>(RING_MS);
  function enter() {
    if (!act) return keyLine.say(KEY_SAYS.permission);
    if (card.kind === "question" && !complete) return sayMissing(false);
    if (!settled) return keyLine.say(KEY_SAYS.moment);
    if (heavy) {
      ring(true);
      return keyLine.say(KEY_SAYS.heavy);
    }
    keyLine.clear();
    startUndo(act);
  }
  useKey("Enter", enter, keys && open && !done);
  // Q reaches every open card that takes keys, heavy or not, once settled: it asks the Queen through the undo window (one
  // ask per press, ADR 0003) while her word is idle or failed, else it says why. It stays live through an ask's own window.
  const askArmed = settled && open && !posting && (card.word?.state === "idle" || card.word?.state === "failed");
  function q() {
    if (!settled) return keyLine.say(Q_SAYS.moment);
    if (!card.word) return keyLine.say(Q_SAYS.off);
    if (card.word.state === "ready") return keyLine.say(Q_SAYS.ready);
    if (!askArmed) return keyLine.say(Q_SAYS.busy);
    keyLine.clear();
    startAsk("ask");
  }
  useKey("q", q, keys && live && !done);
  // 1 to 4 reach the card whenever it takes keys: they choose in the current question (or on a plan), else say why not.
  const numbered = keys && open && !done;
  const numberKey = (n: number) => () => {
    if (card.kind === "permission") return keyLine.say(KEY_SAYS.permission);
    if (card.kind === "plan") {
      if (n >= PLAN_OPTIONS.length) return keyLine.say(KEY_SAYS.plan);
      keyLine.clear();
      return setApprove(n === 0);
    }
    if (!questions.length) return keyLine.say("This card has no question to choose in.");
    const options = questions[current].options ?? [];
    if (n >= options.length) return keyLine.say(`${nameOf(current, true)} has ${options.length} option${options.length === 1 ? "" : "s"}.`);
    toggle(current, options[n].label, true);
  };
  useKey("1", numberKey(0), numbered);
  useKey("2", numberKey(1), numbered);
  useKey("3", numberKey(2), numbered);
  useKey("4", numberKey(3), numbered);
  useKey("d", () => setRaw((shown) => !shown), keys);
  // A cap promises that the card takes the key; one typed in a text box or the terminal, or kept for a starting lead, never reaches it.
  const typing = useTyping();
  const caps = !typing && !keeping;
  const enterCap = armed && caps && <kbd aria-hidden="true">Enter</kbd>;
  /** The options her ready word picked, per question: marked on the tiles, never chosen. */
  const queensPick = card.word?.state === "ready" ? card.word.picks : undefined;
  /** The Queen's slot, when her word is on for this card. */
  const slot = card.word && (!done || card.word.state === "ready") && (
    <QueenSlot word={card.word} asking={asking !== null} steward={steward} error={wordError} posting={posting} cap={askArmed && caps} onAsk={() => void ask()} />
  );
  /** Enter in an "Other" box: leaves the box (which starts the card's second again) with the text kept, and says what comes next; on a closed card nothing, so the next Space stays in the box. */
  function typedEnter(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" || e.nativeEvent.isComposing || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (done) return;
    e.currentTarget.blur();
    if (!complete) return sayMissing(false, "Typed. ");
    keyLine.say(keys && !heavy ? "Typed. Press Enter again to send." : "Typed. Click the Send button to send.");
  }
  /** A click on Send: sends at once when every question has an answer, else says which is missing. */
  function clickSend() {
    if (!complete) return sayMissing(true);
    if (act) void send(act.body);
  }
  /** The foot's button row: Send (or Allow and Deny) and the words beside it, by the card's shape. */
  const row =
    card.kind === "permission" ? (
      <div className="act">
        <button type="button" className="go" disabled={pending} onClick={() => void send({ decision: "allow" })}>{heavy ? "Allow once" : "Allow"}</button>
        <button type="button" className="go ghost" disabled={pending} onClick={() => void send({ decision: "deny" })}>Deny</button>
        <span className="hint">A permission is a click</span>
        <span className="note">Allow runs it once; Deny tells the agent no.</span>
      </div>
    ) : (
      <div className="act">
        <button type="button" className={`go${ringing ? " ring" : ""}`} disabled={pending} onClick={clickSend}>
          {sendWords}
          {enterCap}
        </button>
        {!complete && <span className="count">{questions.length === 1 ? "Choose an answer to send" : `${questions.length - left} of ${questions.length} chosen`}</span>}
        {heavy && complete && <span className="why">High stakes: click to send</span>}
      </div>
    );
  /** The terminal session's app, as the foot names it; undefined for a session with no terminal. */
  const where = terminalName(facts.alsoIn?.terminal);
  const shut = done ? closedFoot(closed, card.kind, questions, where, unheard) : null;
  /** Closed by the terminal-only mark: the dialog still waits in its terminal, so the card keeps its way there. */
  const byMark = done && closed.by === "terminal-only";
  /** On a closed card: the user's own answer was on its way, in the undo window or refused as too late, and did not count; not when an earlier send may be the answer that was taken. */
  const unsent = done && (cancelled || late) && !(unheard && closed.by === "funtown") ? unsentWords(closed.by, where) : null;
  /** The foot: the picks on a card with several questions, the button row and the key line; the undo window or "Sent" in their place. */
  const foot = (
    <div className="foot">
      {shut ? (
        <>
          <div className={`closed-box ${unsent ? "yellow" : shut.green ? "green" : "plain"}`} role="status">
            <p>{shut.words}</p>
            {shut.answers && (
              <ol className="picks">
                {questions.flatMap((q, i) => (shut.answers?.[i] === undefined ? [] : [<li key={q.question}><span>{nameOf(i, true)}</span> {shut.answers[i]}</li>]))}
              </ol>
            )}
          </div>
          {unsent && <p className="unsent" role="status">{unsent}</p>}
          <p className="closed-next">
            {byMark ? "Nothing to do here." : "Nothing to do."}
            {onNext && <button type="button" onClick={onNext}>Next ask{caps && <> <kbd aria-hidden="true">Space</kbd></>}</button>}
            {onClose && <button type="button" onClick={onClose}>Close <kbd aria-hidden="true">Esc</kbd></button>}
          </p>
        </>
      ) : waiting ? (
        <div className="sending" role="status">
          Sending {waiting.words}... <small><kbd>Esc</kbd> to undo</small>
        </div>
      ) : sent ? (
        <SentWords terminal={card.agent === null ? facts.alsoIn?.terminal : undefined} />
      ) : (
        <>
          {questions.length > 1 && (
            <ol className="picks">
              {questions.map((q, i) => (
                <li key={q.question} className={shownOf(i) ? undefined : "none"}>
                  <span>{nameOf(i, true)}</span> {shownOf(i) || "not chosen yet"}
                </li>
              ))}
            </ol>
          )}
          {row}
          <KeyLine text={keyLine.text} />
        </>
      )}
      {error && !shut && <p role="alert" className="error">{error}</p>}
    </div>
  );

  return (
    <div ref={root} className={`answer-card ${card.kind}${waiting || sent ? " dim" : ""}${shut ? " closed" : ""}${byMark ? " left" : ""}`} data-sev={level} style={{ "--sev": sev.colour, "--high": SEVERITY.high.colour } as CSSProperties} role="group" aria-label={`${card.kind} request`}>
      <p className="who">
        {asker.task ? <><b>{asker.task.description}</b> ({asker.name})</> : <><b>{asker.name}</b>{asker.role && ` (${asker.role})`}</>} · {project}
        {under && ` · under ${under}`} · {done ? "waited" : "waiting"} {waited(card.at, done ? closed.at : now)}
      </p>
      {facts.alsoIn && <TerminalLine {...facts.alsoIn} lead={card.lead} left={byMark} subagent={card.agent !== null} hideButton={done && !byMark} />}
      <div className="weigh">
        <span className="marks" aria-hidden="true">
          {[1, 2, 3].map((n) => <i key={n} className={n <= sev.marks ? "on" : undefined} />)}
        </span>
        <b>{sev.word}</b> <span>{reason}</span>
      </div>
      {/* The header's words after its level word (the level is in the meter above) are the question's topic. */}
      {questions.length === 1 && topicOf(questions[0].header) && <p className="topic">{topicOf(questions[0].header)}</p>}
      <Clamp as="h3" className="ask" lines={cut}>{askOf(card, questions)}</Clamp>
      {goal && (
        <Clamp as="p" className="goal" lines={2}>
          {goal.goal && <>For <b>{goal.goal}</b> · </>}
          {goal.where}
        </Clamp>
      )}
      {goal?.spec && <p className="goal">Spec: {goal.spec}</p>}
      {heavy ? (
        <div className="stakes">
          <p className="why">{stakesOf(card.severity)}</p>
          {wordsOf(card, questions).map((words) => <p key={words} className="words">{words}</p>)}
          {command !== undefined && <pre className="cmd">{command}</pre>}
          {asker.step && <p>Last step: {asker.step}</p>}
        </div>
      ) : (
        command !== undefined && <pre className="cmd">{command}</pre>
      )}
      {card.kind === "question" && (
        <>
          {questions.map((q, i) => (
            <fieldset key={q.question} ref={(el) => void (fieldsets.current[i] = el)} aria-current={questions.length > 1 && i === current ? "true" : undefined} className={questions.length > 1 ? (i === current ? "ruled current" : "ruled") : undefined}>
              {questions.length > 1 && (
                <legend className={keyLine.mark === i ? "missing" : undefined}>
                  <span className="num" aria-hidden="true">{i + 1}</span>
                  {q.question} <small>· {[topicOf(q.header), SEVERITY[card.questions?.[i]?.level ?? "unstated"].word].filter(Boolean).join(" · ")}</small>
                </legend>
              )}
              <Tiles options={q.options ?? []} pick={card.questions?.[i]?.pick ?? null} queen={queensPick?.[i]} chosen={chosen[i]} multi={!!q.multiSelect} cut={cut} numbered={numbered && caps && (questions.length === 1 || i === current)} off={done} onToggle={(label) => toggle(i, label)} />
              <label className="tile other">
                Other
                <input type="text" aria-label={`Other: ${q.question}`} placeholder="your own answer" value={typed[i]} readOnly={done} onFocus={() => setCurrent(i)} onKeyDown={typedEnter} onChange={(e) => { keyLine.clear(); setTyped(typed.map((t, j) => (j === i ? e.target.value : t))); }} />
              </label>
            </fieldset>
          ))}
        </>
      )}
      {card.kind === "plan" && (
        <>
          {top.length > 0 ? (
            <div className="plantop">{top.map((line, i) => <p key={i}>{line}</p>)}</div>
          ) : (
            <Clamp as="p" className="plantop" lines={cut}>{plan}</Clamp>
          )}
          <Tiles options={PLAN_OPTIONS} pick={0} queen={queensPick?.[0]} chosen={[approve ? "Approve" : "Keep planning"]} multi={false} numbered={numbered && caps} off={done} onToggle={(label) => { keyLine.clear(); setApprove(label === "Approve"); }} />
          {!approve && <textarea className="note" aria-label="Note to the agent" placeholder="Your note to the agent (optional)" rows={2} readOnly={done} value={note} onChange={(e) => setNote(e.target.value)} />}
        </>
      )}
      {slot}
      {foot}
      <div className="tail">
        <button type="button" aria-expanded={raw} onClick={() => setRaw(!raw)}>
          {raw ? "Hide raw detail" : "Raw detail"}
          {keys && caps && <kbd aria-hidden="true">D</kbd>}
        </button>
        {!heavy && asker.step && <span>Last step: {asker.step}</span>}
        {asker.letter !== undefined && onLetter && <button type="button" onClick={onLetter}>Newest letter</button>}
      </div>
      {raw && (
        <pre className="raw">
          {JSON.stringify(card.input, null, 2)}
          {card.suggestions && `\n\npermission_suggestions: ${JSON.stringify(card.suggestions, null, 2)}`}
        </pre>
      )}
    </div>
  );
}
