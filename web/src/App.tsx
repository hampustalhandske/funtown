import { lazy, Suspense, useCallback, useEffect, useState, useRef, type FormEvent } from "react";
import { isOldPhase } from "../../server/recommended.ts";
import type { Card, Character, Closed, House, Lead, Parcel, Stage, Town } from "../../server/types.ts";
import { AnswerCard, LetterById, SentNote } from "./AnswerCard.tsx";
import { keepApp } from "./app-query.ts";
import { KeyLine, useKeyLine } from "./KeyLine.tsx";
import { askOf } from "./brief.ts";
import { MorningButton } from "./Morning.tsx";
import { LazyBoundary } from "./LazyBoundary.tsx";
import { finishedWords, NeedsList, NotifyButton, Toasts, useAlerts, useLetterKey, useMute, useNow, waited, type Lettered } from "./needs.tsx";
import { isFinished, isLoud, isQuiet, leftToTerminal, urgencyList, type Entry } from "./urgency.ts";
import { closePanes, useKey, useLayer, useWalk, walkOn } from "./keys.ts";
import { useKeptCards } from "./kept-cards.ts";
import { TerminalOnlyButton } from "./terminal-only.tsx";
import { CHECK_WORDS, FIRE_UNDER_FOG, fogLine, fogWords, glanceOf, LOST_MS, townFog, WAITS, type Glance } from "./glance.ts";
import { ageWords, givenCounts, oldDays } from "./phase-words.ts";
import { nextWords, planWords } from "./plan-words.ts";
import { KeySheet, useKeySheet } from "./KeySheet.tsx";
import { post, type Failure } from "./post.ts";
import { useJump } from "./jump.ts";
import { Starting, StartNotes, useStarts } from "./Starts.tsx";
import { SwitchButton } from "./Switch.tsx";
import { ReplyBox } from "./ReplyBox.tsx";
import { SessionTerminal } from "./Terminal.tsx";
import { AttachLine } from "./AttachLine.tsx";
import { EndedPanel, EndedRow, ExitLine } from "./EndedPanel.tsx";
import { endedPane } from "./ended.ts";
import { SETUP_HINT, WhatNext } from "./WhatNext.tsx";

// The terminal and the reply box load with the page, so Show terminal never waits on a download.
// Only the letters' Markdown renderer is lazy, which keeps it out of the first page load.
const Letters = lazy(() => import("./Letters.tsx").then((m) => ({ default: m.Letters })));

const STAGE_LABEL: Record<Stage, string> = {
  working: "working",
  needs_you: "needs you",
  done: "done",
};

/** The word for a character's stage: "finished" once its turn has ended (see `isFinished`). */
const stageWord = (c: Character, terminalOnly: boolean) => (isFinished(c, terminalOnly) ? "finished" : STAGE_LABEL[c.stage]);

/** A coloured dot (CSS), grey for a quiet wait, followed by the stage's word; the colour never carries the meaning alone. */
function StageLabel({ character, terminalOnly }: { character: Character; terminalOnly: boolean }) {
  return (
    <>
      <span className={`dot${isQuiet(character, terminalOnly) ? " quiet" : ""}`} data-stage={character.stage} aria-hidden="true" />
      {stageWord(character, terminalOnly)}
    </>
  );
}

/** What a needs_you character waits for, and where (for you, or in its own terminal); a finished one says how long ago it finished. */
const waitWords = (c: Character, terminalOnly: boolean, now: number): string =>
  finishedWords(c, terminalOnly, now) ?? `${leftToTerminal(c, terminalOnly) ? "waiting in its terminal" : "waiting for you"}: ${c.needs}`;

/**
 * The switch for early attach: on, a background lead's panel open this long starts the session's `claude attach`
 * out of view, so Show terminal has its screen at once. Off (false), the terminal connects on Show terminal.
 */
const EARLY_ATTACH: number | false = 300;

/**
 * Subscribes to the server's Town stream; gives the latest Town (null before the first), whether the server has
 * restarted since the page loaded (which leaves the page's token stale), and `lostAt`: when the stream errored,
 * once it has stayed down for `LOST_MS` (null while the page has the stream). The next frame clears it; the page
 * never reloads by itself.
 */
export function useTown(): [Town | null, boolean, number | null] {
  const [town, setTown] = useState<Town | null>(null);
  const [restarted, setRestarted] = useState(false);
  const [lostAt, setLostAt] = useState<number | null>(null);
  useEffect(() => {
    let first: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stopTimer = () => {
      clearTimeout(timer);
      timer = undefined;
    };
    const source = new EventSource("/stream");
    source.addEventListener("state", (event) => {
      const next = JSON.parse(event.data) as Town;
      first ??= next.started;
      if (next.started !== first) setRestarted(true);
      stopTimer();
      setLostAt(null);
      setTown(next);
    });
    // Errors repeat while the server stays down: the first starts the count and a reopened stream stops it.
    source.addEventListener("open", stopTimer);
    source.addEventListener("error", () => {
      if (timer !== undefined) return;
      const erroredAt = Date.now();
      timer = setTimeout(() => setLostAt((was) => was ?? erroredAt), LOST_MS);
    });
    return () => {
      stopTimer();
      source.close();
    };
  }, []);
  return [town, restarted, lostAt];
}

function CharacterRow({
  character,
  avatar,
  worktree,
  terminalOnly,
  now,
  onSelect,
}: {
  character: Character;
  avatar: string;
  /** The page's clock, which a finished turn's age is told by. */
  now: number;
  /** Whether its lead is marked terminal-only: its asks are then grey, as the quiet things are. */
  terminalOnly: boolean;
  /** The last part of the folder a run works in, when that is not its house's folder. */
  worktree?: string;
  onSelect: (id: string) => void;
}) {
  const { name, stage, needs, letter, role, tags, task } = character;
  // The session's kind in words: a marked terminal session says terminal-only, whose asks stay in its terminal.
  const kind = !("kind" in character) ? null : character.kind === "background" ? "background" : terminalOnly ? "terminal-only" : "terminal";
  return (
    <button
      type="button"
      className={`character ${isQuiet(character, terminalOnly) ? "quiet" : stage}`}
      data-stage={stage}
      aria-label={[name, task?.description, kind, stageWord(character, terminalOnly)].filter(Boolean).join(", ")}
      onClick={() => onSelect(character.id)}>
      <span className="avatar" aria-hidden="true">{avatar}</span>
      <span className="body">
        <span className="line">
          <span className="name">{name}</span>
          {task && <span className="task">{task.description}</span>}
          {kind && <span className="kind">{kind}</span>}
          <span className="stage"><StageLabel character={character} terminalOnly={terminalOnly} /></span>
          {worktree && <span className="badge worktree">{worktree}</span>}
          {role && <span className="badge role">{role}</span>}
          {tags?.map((tag) => <span key={tag} className="badge tag">{tag}</span>)}
          {letter !== undefined && <span className="mail" role="img" aria-label="has a letter">✉</span>}
        </span>
        {stage === "needs_you" && needs && <span className="activity">{waitWords(character, terminalOnly, now)}</span>}
        <Overlaps overlaps={(character as Partial<Lead>).overlaps} />
      </span>
    </button>
  );
}

/** Warnings for files this lead's run and another listed run both touched. */
function Overlaps({ overlaps }: { overlaps: Lead["overlaps"] }) {
  return (overlaps ?? []).map((o) => (
    <span key={`${o.file}|${o.with}`} className="overlap">⚠ also editing {o.file} with {o.withName}</span>
  ));
}

const REVIEW_LABEL = { idle: "Ask steward to review", queued: "queued", reviewing: "reviewing", ready: "review ready ✉" } as const;

/** Asks the steward to review PR `number` of the house in `cwd`; gives the failure, or null once it is queued. */
export function askReview(cwd: string, number: number): Promise<Failure | null> {
  return post("/review", { cwd, number }, [204]);
}

/** A ready review to show in the steward's panel: the PR's number and her review letter's id. */
export type Review = { pr: number; letter: string };

/** What a PR's checks say in words: "checks failed 12m ago" (plain "checks failed" without a time), "checks running", "checks passed", "no checks". */
export function checkWords(parcel: Pick<Parcel, "checks" | "redAt">, now: number): string {
  const words = CHECK_WORDS[parcel.checks];
  return parcel.checks === "red" && parcel.redAt !== undefined ? `${words} ${waited(parcel.redAt, now)} ago` : words;
}

/** The failure of the last ask for a review of PR `number` in the house at `cwd` (null while none), and the function that asks. */
function useAskReview(cwd: string, number: number): [string | null, () => Promise<void>] {
  const [error, setError] = useState<string | null>(null);
  return [error, async () => setError((await askReview(cwd, number))?.message ?? null)];
}

/** An open PR: number, title, draft mark, its checks in words, "waits for you" when `waits`, a link, and its review: a button to ask for one, or (when ready) the steward's panel with it. */
function ParcelItem({ parcel, cwd, waits, onOpen }: { parcel: Parcel; cwd: string; waits: boolean; onOpen: (steward: string, review?: Review) => void }) {
  const { review } = parcel;
  const [error, ask] = useAskReview(cwd, parcel.number);
  const now = useNow(15_000);
  return (
    <li className="parcel">
      <a href={parcel.url} target="_blank" rel="noreferrer">#{parcel.number} {parcel.title}</a>
      {parcel.draft && <>{" "}<span className="badge">draft</span></>}{" "}
      <span className="checks" data-checks={parcel.checks}>{checkWords(parcel, now)}</span>
      {waits && <>{" "}<span className="waits">{WAITS}</span></>}
      {review &&
        (review.state === "idle" || review.steward ? (
          <button
            type="button"
            className="review"
            data-state={review.state}
            onClick={() => (review.state === "idle" ? void ask() : onOpen(review.steward as string, review.letter === undefined ? undefined : { pr: parcel.number, letter: review.letter }))}>
            {REVIEW_LABEL[review.state]}
          </button>
        ) : (
          <span className="review" data-state={review.state}>{REVIEW_LABEL[review.state]}</span>
        ))}
      {error && <span role="alert" className="error">{error}</span>}
    </li>
  );
}

/** What a house's fire says: "burning", "handled", or under fog, which can't be sure of a fire, "failed when last read"; null with no fire. */
function fireWord(glance: Glance): string | null {
  return glance.fire === "none" ? null : glance.fire === "burning" && glance.fog ? FIRE_UNDER_FOG : glance.fire;
}

/** What `house` says of itself, for the PR pane and the town's list: its fire word and, under fog, when its PRs were last read. Empty for a calm house. */
export function houseState(house: House, glance: Glance): string[] {
  const fire = fireWord(glance);
  return [...(fire === null ? [] : [fire]), ...(glance.fog ? [fogWords(house)] : [])];
}

/** The PR a pane shows: its number in the house at `cwd`. */
export type PrTarget = { cwd: string; number: number };

/**
 * A small pane for one PR of `house`, shared by both pages: its facts, the house's word and the PR's own, its review,
 * and an "Open PR" link only a click follows. `now` is the page's clock; `onReview` gets the steward's id and her
 * review's letter. Opening the pane asks and opens nothing.
 */
export function PrPane({ house, parcel, now, onReview, onClose }: { house: House; parcel: Parcel; now: number; onReview: (steward: string, review: Review) => void; onClose: () => void }) {
  const [error, ask] = useAskReview(house.cwd, parcel.number);
  useLayer("pane", true, onClose);
  const { review } = parcel;
  const glance = glanceOf(house, now);
  const state = houseState(house, glance);
  // The house's word names the project and stays apart from the PR's own: a green PR in a burning house doesn't burn.
  const houseLine = state.length === 0 ? null : glance.fog ? `${house.project}: ${state.join(", ")}` : `${house.project} is ${state[0]}`;
  return (
    <aside className="panel pr-pane" role="dialog" aria-label={`Pull request ${parcel.number}`}>
      <button type="button" className="close" aria-label="Close" onClick={onClose}>✕</button>
      <h2>#{parcel.number} {parcel.title}</h2>
      {parcel.draft && <p><span className="badge">draft</span></p>}
      <p className="checks" data-checks={parcel.checks}>{checkWords(parcel, now)}</p>
      {houseLine && <p className="house-word">{houseLine}</p>}
      {glance.waiting.includes(parcel) && <p className="waits">{WAITS}</p>}
      {review?.state === "idle" && <button type="button" onClick={() => void ask()}>{REVIEW_LABEL.idle}</button>}
      {(review?.state === "queued" || review?.state === "reviewing") && <p className="review" data-state={review.state}>{REVIEW_LABEL[review.state]}</p>}
      {review?.state === "ready" &&
        (review.steward && review.letter !== undefined ? (
          <button type="button" className="review" data-state="ready" onClick={() => onReview(review.steward as string, { pr: parcel.number, letter: review.letter as string })}>Read her review</button>
        ) : (
          <p className="review" data-state="ready">{REVIEW_LABEL.ready}</p>
        ))}
      {error && <p role="alert" className="error">{error}</p>}
      <p><a href={parcel.url} target="_blank" rel="noopener noreferrer">Open PR</a></p>
    </aside>
  );
}

type Select = (lead: string, id: string, review?: Review) => void;

/** The listed steward (the Queen's session), if there is one: the card's slot tells "starting" from "busy" by it and fetches her word from it. */
export const stewardOf = (town: Town | null): Lead | undefined => town?.houses.flatMap((house) => house.leads).find((lead) => lead.steward);

/** What a pane with two or more cards says when a card key is pressed. */
const TWO_CARDS = "Two cards here: click the one to answer.";

/**
 * Cards of `lead` in `house`, each with its brief's facts; with `only`, just the cards of that character.
 * A card from a subagent the lead doesn't list yet counts as the lead's. `onLetter` gets the asker's id. In a `pane`,
 * the only card there takes the card keys. Outside one, a card of `inPane` (the character whose pane is open) is one
 * line pointing there, so the same card never shows two choices. A pane with two or more cards takes Enter, 1 to 4, Q
 * and D itself, only to say in a key line above its cards why none of them acts. A card that took its answer and has
 * left the state leaves its "Sent" words in its place for a moment (`SentNote`), as the card could not say it.
 * A pane also keeps a card something else closed (the State's `closed` has it) where it was, dimmed with its foot, until
 * the pane closes or moves on: `onNext` (absent when nothing else waits) and `onClose` are the foot's two buttons.
 * `keeping` is whether what is typed now goes to a starting lead and not to the card.
 */
function Cards({ lead, house, cards, closed, steward, only, pane = false, keeping, inPane, onLetter, onNext, onClose }: {
  lead: Lead; house: House; cards: Card[]; closed?: Closed[]; steward?: Lead; only?: string; pane?: boolean; keeping?: boolean; inPane?: string; onLetter: (id: string) => void; onNext?: () => void; onClose?: () => void;
}) {
  const subagentOf = (card: Card) => lead.subagents.find((s) => s.id === card.agent);
  const mine = cards.filter((card) => card.lead === lead.id && (only === undefined || (subagentOf(card)?.id ?? lead.id) === only));
  // Cards this list sent an answer for, whose note shows once the card is no longer in `mine`.
  const [sent, setSent] = useState<Card[]>([]);
  const [kept, drop] = useKeptCards(mine, pane ? closed : undefined, sent.map((card) => card.id));
  const dropNote = useCallback((id: string) => setSent((cards) => cards.filter((card) => card.id !== id)), []);
  const notes = sent.filter(({ id }) => !mine.some((card) => card.id === id));
  // Open cards count for the keys: a closed card stays dimmed in its place and takes none but D, when it is alone.
  const several = pane && mine.length > 1;
  const keyLine = useKeyLine();
  const crowded = () => keyLine.say(TWO_CARDS);
  useKey("Enter", crowded, several);
  useKey("1", crowded, several);
  useKey("2", crowded, several);
  useKey("3", crowded, several);
  useKey("4", crowded, several);
  useKey("q", crowded, several);
  useKey("d", crowded, several);
  // In the order the cards came, a closed one in its place.
  const shown = [...mine.map((card) => ({ card, closed: undefined as Closed | undefined })), ...kept].sort((a, b) => a.card.at - b.card.at);
  const list = shown.map(({ card, closed: entry }) => {
    const asker = subagentOf(card) ?? lead;
    if (!pane && asker.id === inPane) {
      const questions = Array.isArray(card.input.questions) ? (card.input.questions as { question: string }[]) : [];
      return <p key={card.id} className="in-pane">{asker.name}: {askOf(card, questions)} · open in the panel</p>;
    }
    const facts = {
      asker, under: asker === lead ? undefined : lead.name, project: house.project, phase: house.phase,
      alsoIn: lead.terminal === undefined ? undefined : { terminal: lead.terminal, folder: lead.cwd.slice(lead.cwd.lastIndexOf("/") + 1), terminalOnly: lead.terminalOnly === true },
    };
    const alone = entry ? mine.length === 0 && kept.length === 1 : mine.length === 1;
    return (
      <AnswerCard
        key={card.id} card={card} facts={facts} closed={entry} keys={pane && alone} keeping={keeping} steward={steward} onLetter={() => onLetter(asker.id)}
        onSent={(sentCard) => { setSent((cards) => [...cards, sentCard]); drop(sentCard.id); }} onNext={onNext} onClose={onClose}
      />
    );
  });
  const afterwards = notes.map(({ id, agent }) => <SentNote key={id} terminal={agent === null ? lead.terminal : undefined} onDone={() => dropNote(id)} />);
  // The key line's slot is there with no line in it, so the cards keep their place, and with it their state, as it comes and goes.
  return <>{several && <KeyLine text={keyLine.text} />}{list}{afterwards}</>;
}

/** The character whose pane is open, if any. */
type Open = { lead: string; id: string } | null;

function LeadItem({ lead, house, now, cards, steward, open, onSelect }: { lead: Lead; house: House; now: number; cards: Card[]; steward?: Lead; open: Open; onSelect: Select }) {
  return (
    <li className="lead">
      <CharacterRow character={lead} avatar="🧑‍💻" now={now} worktree={lead.cwd !== house.cwd ? lead.cwd.split("/").pop() : undefined} terminalOnly={lead.terminalOnly === true} onSelect={(id) => onSelect(lead.id, id)} />
      {lead.subagents.length > 0 && (
        <ul className="subagents" aria-label={`${lead.name} subagents`}>
          {lead.subagents.map((sub) => (
            <li key={sub.id}>
              <CharacterRow character={sub} avatar="🤖" now={now} terminalOnly={lead.terminalOnly === true} onSelect={(id) => onSelect(lead.id, id)} />
            </li>
          ))}
        </ul>
      )}
      <Cards lead={lead} house={house} cards={cards} steward={steward} inPane={open?.lead === lead.id ? open.id : undefined} onLetter={(id) => onSelect(lead.id, id)} />
    </li>
  );
}

/** Asks the user, then removes `house` from Funtown; gives the failure, or null once removed or when the user says no. */
export async function removeProject(house: House): Promise<Failure | null> {
  if (!window.confirm(`Remove ${house.project} from Funtown? Its shell ends; sessions keep running.`)) return null;
  return post("/projects/remove", { cwd: house.cwd }, [204, 404]);
}

/** The "Add project" form: an absolute folder path; shows the server's reason when it refuses. */
export function AddProject() {
  const [cwd, setCwd] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function add(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const failed = await post("/projects", { cwd: cwd.trim() }, [200, 201]);
    setError(failed?.message ?? null);
    if (!failed) setCwd("");
  }
  return (
    <form className="add-project" onSubmit={add}>
      <input aria-label="Project folder" placeholder="/absolute/path/to/project" value={cwd} onChange={(e) => setCwd(e.target.value)} />
      <button type="submit" disabled={cwd.trim() === ""}>Add project</button>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}

function HouseCard({
  house,
  now,
  loud,
  cards,
  steward,
  open,
  keeping,
  onSelect,
  onNew,
  onNext,
}: {
  house: House;
  /** The page's clock, which the house's glance is judged by. */
  now: number;
  /** Whether the urgency list holds anything loud (tiers 1 to 3) for this house: its border is red then. */
  loud: boolean;
  cards: Card[];
  steward?: Lead;
  open: Open;
  /** Whether what is typed now goes to a lead this house is starting. */
  keeping: boolean;
  onSelect: Select;
  /** Starts a lead in this house; gives the failure, or null once started (it opens when it is listed). */
  onNew: () => Promise<Failure | null>;
  /** Opens the What next pane of this house. */
  onNext: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [shell, setShell] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Clears the last error, runs `fn`, shows its failure, and flags a 500 so the setup hint can appear. */
  async function attempt(fn: () => Promise<Failure | null>) {
    setError(null);
    setFailed(false);
    const reason = await fn();
    setError(reason?.message ?? null);
    setFailed(reason?.status === 500);
    return reason;
  }
  async function start() {
    if (pending) return;
    setPending(true);
    await attempt(() => onNew());
    setPending(false);
  }
  async function closeShell() {
    setError(null);
    setFailed(false);
    setError((await post("/shells/close", { cwd: house.cwd }, [204, 404]))?.message ?? null);
    setShell(false);
  }
  async function remove() {
    setFailed(false);
    setError((await removeProject(house))?.message ?? null);
  }
  const glance = glanceOf(house, now);
  const fire = fireWord(glance);
  const { phase } = house;
  const old = phase !== undefined && isOldPhase(phase.at, now);
  const plan = house.plan && planWords(house.plan, now);
  const next = house.next && nextWords(house.next, now);
  const planLine = plan && (
    <span className={`plan-line${plan.inPlace ? "" : " quiet"}`}>
      <b>{plan.name}</b> {plan.text}
      {plan.state && <> · <span className="plan-state">{plan.state}</span></>}
      {plan.tail}
    </span>
  );
  return (
    <section className={`house${loud ? " needs_you" : ""}`} aria-label={house.project} title={house.cwd}>
      <h2>
        🏠 {house.project}
        {fire && <span className={`badge ${fire === "burning" || fire === "handled" ? fire : "fog"}`}>{fire}</span>}
        {glance.fog && <span className="badge fog">{fogWords(house)}</span>}
        {phase && <span className={`badge phase${old ? " grey" : ""}`}>{phase.phase}</span>}
        {phase && old && <span className="badge grey">old: {oldDays(phase.at, now)} days</span>}
        {!phase && !house.plan && !house.next && !house.leads.some((lead) => lead.steward) && <span className="badge grey">no phase file</span>}
        {phase && <span className="phase-age">written {ageWords(phase.at, now)}</span>}
        {phase?.tickets && givenCounts(phase.tickets).map(({ state, n }) => (
          <span key={state} className={`chip${state === "blocked" && n > 0 ? " red" : ""}`}>{n} {state}</span>
        ))}
        {!plan?.inPlace && (phase?.summary || phase?.note) && <span className="phase-note">{phase.summary || phase.note}</span>}
        {plan?.inPlace && planLine}
        {house.phase?.goal && <span className="phase-line">goal: {house.phase.goal}</span>}
        {!plan?.inPlace && house.phase?.spec && <span className="phase-line">spec: {house.phase.spec}</span>}
        {!plan?.inPlace && planLine}
        {next && <span className={`phase-line next-line${next.old ? " old" : ""}`} title={house.next!.why}>{next.text}</span>}
      </h2>
      <ul>
        {house.leads.map((lead) => (
          <LeadItem key={lead.id} lead={lead} house={house} now={now} cards={cards} steward={steward} open={open} onSelect={onSelect} />
        ))}
        {house.ended?.map((session) => <EndedRow key={session.sessionId} session={session} now={now} onOpen={() => onSelect(session.sessionId, session.sessionId)} />)}
      </ul>
      {house.parcels && house.parcels.length > 0 && (
        <ul className="parcels" aria-label={`${house.project} pull requests`}>
          {house.parcels.map((parcel) => (
            <ParcelItem key={parcel.number} parcel={parcel} cwd={house.cwd} waits={glance.waiting.includes(parcel)} onOpen={(id, review) => onSelect(id, id, review)} />
          ))}
        </ul>
      )}
      {house.added && !house.seen && <p className="hint">{SETUP_HINT}</p>}
      {/* not `disabled` while it starts, which would drop the keyboard focus */}
      <button type="button" className="new-session" onClick={() => void start()} aria-disabled={pending || undefined} aria-busy={pending || undefined}>
        New session
      </button>
      <Starting on={pending} keeping={keeping} />
      <button type="button" onClick={onNext}>
        Next step...
      </button>
      <button type="button" role="tab" aria-selected={shell} onClick={() => setShell(!shell)}>
        Shell
      </button>
      {house.added && (
        <button type="button" onClick={remove}>
          Remove project
        </button>
      )}
      {shell && (
        <div role="tabpanel" aria-label="Shell">
          <button type="button" onClick={closeShell}>Close shell</button>
          <LazyBoundary>
            <SessionTerminal shell={house.cwd} />
          </LazyBoundary>
        </div>
      )}
      {failed && error && !(house.added && !house.seen) && <p className="hint">{SETUP_HINT}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}

/**
 * What the narrow panel says when a session's terminal closes with `code`: a detach (4000), the client's own
 * non-zero exit (4001 to 4255: the last line it printed), or Funtown's own close, in words.
 */
function endOf(code: number, lastLine: string): { failed: string } | "detached" {
  if (code === 4000) return "detached";
  const unknown = "Couldn't attach to the session.";
  if (code > 4000 && code <= 4255) return { failed: lastLine || unknown };
  if (code === 1006) return { failed: "Lost the connection to Funtown." };
  if (code === 1011) return { failed: "Couldn't start the session's client." };
  return { failed: unknown };
}

/** The started line of a lead's panel: the recipe, then the model each part ran on ("Standard" when none was chosen). */
function startedWords({ recipe, model, agentsModel }: NonNullable<Lead["started"]>): string {
  const name = (m?: string) => (m ? m[0].toUpperCase() + m.slice(1) : "Standard");
  return `${recipe} · Run on ${name(model)} · Agents on ${name(agentsModel)}`;
}

/** The model a worker runs on, for the line under its task: the lead's Agents on model over the call's, capitalised. */
function modelWords(task: NonNullable<Character["task"]>, agentsModel: string | undefined): string {
  const model = agentsModel ?? task.model;
  return model ? model[0]!.toUpperCase() + model.slice(1) : "its agent's model";
}

/**
 * Details of one character of `lead` in `house`: stage, need, its cards, a steward's `review` fetched by its letter id
 * (so a later letter never hides it), its letters, its subagents (for a lead) and a button that focuses its terminal.
 * `withTerminal` opens a background lead's with its terminal shown and the keyboard in it; every other opening has it hidden.
 * `typed` is what was typed for the lead while it started, which that terminal gets first, once. `keeping` is whether what is
 * typed now goes to a lead that is starting.
 */
export function Panel({ character, lead, house, now, keeping, cards, closed, more = false, steward, review, withTerminal = false, typed: typedEarly, onClose }: {
  character: Character; lead: Lead; house: House; /** The page's clock. */ now: number; keeping: boolean; cards: Card[]; closed?: Closed[]; /** Whether the urgency list holds anything besides this pane's own character: a closed card's Next ask shows then. */ more?: boolean; steward?: Lead; review?: Review; withTerminal?: boolean; typed?: string[]; onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const jump = useJump(lead.id);
  const [terminal, setTerminal] = useState(withTerminal);
  // Once started (early attach, or the first Show), the terminal stays mounted while the panel lives, hidden out of view
  // whenever it isn't shown, so its socket stays open for the reply box. Closing the panel closes the socket.
  // When the client ends, the terminal goes and `end` says how: null, "detached" (close code 4000) or a line saying
  // why the attach failed. Only Show terminal starts a client again.
  const [started, setStarted] = useState(withTerminal);
  const [typed, setTyped] = useState(typedEarly);
  const [end, setEnd] = useState<{ failed: string } | "detached" | null>(null);
  const screen = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const early = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onEnd = useCallback((code: number, lastLine: string) => {
    // The early attach's timer goes now: the effect's cleanup only runs after the render, and a timer that fires
    // before it would start the ended terminal again, hidden and with no client.
    clearTimeout(early.current);
    // the terminal that held the keyboard is about to go, so Show terminal takes it
    if (screen.current?.contains(document.activeElement)) toggle.current?.focus();
    setEnd(endOf(code, lastLine));
    setTerminal(false);
    setStarted(false);
    setTyped(undefined);
  }, []);
  const background = character.id === lead.id && lead.kind === "background";
  useEffect(() => {
    // A client that ends before the timer does leaves it no say: only Show terminal attaches again.
    if (!background || EARLY_ATTACH === false || end) return;
    early.current = setTimeout(() => setStarted(true), EARLY_ATTACH);
    return () => clearTimeout(early.current);
  }, [background, end]);
  const column = useRef<HTMLDivElement>(null);
  const leaveTerminal = useCallback(() => column.current?.focus(), []);
  const reply = useRef<((text: string) => string | null) | null>(null);
  const stamp = [lead, ...lead.subagents].map((c) => c.letter ?? 0).join(",");
  useLayer("pane", true, onClose, character.id);
  // R is for a background lead's own pane: the cursor goes where a reply is typed, the terminal when it is shown, else the reply box.
  useKey("r", () => {
    const target = terminal ? screen.current : column.current?.querySelector(".reply");
    target?.querySelector("textarea")?.focus();
  }, background);
  // A start that opens this panel while it is open already (a continued lead takes its ended panel's place) shows the terminal as an opening does.
  useEffect(() => {
    if (!withTerminal) return;
    setTerminal(true);
    setStarted(true);
    setTyped(typedEarly);
  }, [withTerminal, typedEarly]);
  // Showing a terminal that was hidden gives it the keyboard again (a new one focuses itself).
  useEffect(() => {
    if (terminal) screen.current?.querySelector("textarea")?.focus();
  }, [terminal]);

  /** Stops the background session; the panel closes once the server has stopped it. */
  async function stop() {
    setError(null);
    setPending(true);
    const failed = await post("/sessions/stop", { lead: lead.id }, [204]);
    setPending(false);
    if (failed) setError(failed.message);
    else onClose();
  }

  const marked = lead.terminalOnly === true;
  // A shown terminal opens the terminal sheet: the panel's lines in a column on the left, the terminal beside it.
  const sheet = background && terminal;
  // A terminal lead's one act here is the jump, a background lead's is Close session.
  const failed = lead.kind === "terminal" ? jump.error : error;
  return (
    <aside className={`panel${sheet ? " sheet" : ""}`} role="dialog" aria-label={`${character.name} details`}>
      <div className="column" ref={column} tabIndex={-1}>
        <button type="button" className="close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
        {/* the lines scroll above the buttons, which stay at the column's bottom */}
        <div className="lines">
          <h2>{character.task?.description ?? character.name}</h2>
          {character.task && <p className="task-of"><span className="whole">{character.name}</span> · on {modelWords(character.task, lead.started?.agentsModel)}</p>}
          <p><StageLabel character={character} terminalOnly={marked} /></p>
          {character.stage === "needs_you" && character.needs && <p>{waitWords(character, marked, now)}</p>}
          {(character.role || character.tags?.length) && (
            <p>
              {character.role && <span className="badge role">{character.role}</span>}
              {character.tags?.map((tag) => <span key={tag} className="badge tag">{tag}</span>)}
            </p>
          )}
          {character.id === lead.id && lead.started && <p className="started">{startedWords(lead.started)}</p>}
          {character.id === lead.id && <Overlaps overlaps={lead.overlaps} />}
          <Cards lead={lead} house={house} cards={cards} closed={closed} steward={steward} only={character.id} pane keeping={keeping} onNext={more ? () => walkOn() : undefined} onClose={onClose} onLetter={() => column.current?.querySelector(".letters")?.scrollIntoView({ block: "nearest" })} />
          {character.id === lead.id && lead.subagents.length > 0 && (
            <ul aria-label="Subagents">
              {lead.subagents.map((sub) => (
                <li key={sub.id}>
                  {sub.name} <StageLabel character={sub} terminalOnly={marked} />
                </li>
              ))}
            </ul>
          )}
          {review && (
            <section className="review-letter" aria-label={`Review of #${review.pr}`}>
              <h3>Review of #{review.pr}</h3>
              <LazyBoundary>
                <Suspense fallback={null}>
                  <LetterById lead={lead.id} id={review.letter} className="letter" />
                </Suspense>
              </LazyBoundary>
            </section>
          )}
          <LazyBoundary>
            <Suspense fallback={null}>
              <Letters lead={lead.id} stamp={stamp} names={Object.fromEntries([lead, ...lead.subagents].map((c) => [c.id, c.name]))} only={character.id === lead.id ? undefined : character.id} />
            </Suspense>
          </LazyBoundary>
          {background && !terminal && (
            <ReplyBox send={(text) => (reply.current ? reply.current(text) : "Not sent: the terminal isn't connected.")} />
          )}
          {background && lead.shortId && <AttachLine shortId={lead.shortId} />}
          {lead.kind === "terminal" && (
            <div className="go-row">
              <button type="button" onClick={() => void jump.go()} disabled={jump.pending}>
                Go to terminal
              </button>
              <TerminalOnlyButton session={lead.id} on={marked} />
            </div>
          )}
          {lead.kind === "terminal" && !marked && character.id === lead.id && <ExitLine />}
        </div>
        {/* Close session stops the session, so the client's exit after it says nothing */}
        {background && !pending && end === "detached" && <p className="activity">Detached; the session keeps running.</p>}
        {background && !pending && end && end !== "detached" && <p role="alert" className="error">{end.failed}</p>}
        {failed && <p role="alert" className="error">{failed}</p>}
        {background && (
          <div className="actions">
            <button type="button" ref={toggle} aria-expanded={terminal} onClick={() => {
              setTerminal(!terminal);
              setStarted(true);
              setEnd(null);
            }}>
              {terminal ? "Hide terminal" : "Show terminal"}
            </button>
            <button type="button" onClick={stop} disabled={pending}>
              Close session
            </button>
          </div>
        )}
      </div>
      {background && started && (
        // Hidden, it is inert: out of the tab order and unfocusable, and the page's CSS keeps it out of view at the sheet's size.
        <div className="screen" ref={screen} inert={!terminal}>
          <LazyBoundary>
            <SessionTerminal lead={lead.id} shown={terminal} typed={typed} reply={reply} onLeave={leaveTerminal} onEnd={onEnd} />
          </LazyBoundary>
        </div>
      )}
    </aside>
  );
}

/** The character whose panel is open, with a steward's review to show in it, or its terminal shown as it opens and what was `typed` for it before. */
type Selection = { lead: string; id: string; review?: Review; terminal?: boolean; typed?: string[] };

/**
 * The character whose panel is open, and the wiring both pages share: the waiting list, mute, sound and toasts, and the
 * sessions started from the page (`Starts.tsx`). A selection whose character leaves the town closes.
 */
export function useSelection(town: Town | null, lostAt: number | null) {
  const [selection, setSelectionOnly] = useState<Selection | null>(null);
  const [prTarget, setPrTarget] = useState<PrTarget | null>(null);
  const [nextCwd, setNextCwd] = useState<string | null>(null);
  // The town page's Settings pane; the work page never opens it.
  const [settings, setSettings] = useState(false);
  // Whether What next shows the plan's specs: the user's wish, not a house's, so it holds over the pane until a reload.
  const [isShown, setShown] = useState(false);
  const planView = { isShown, setShown };
  // One pane at a time: a character's panel, a PR's pane and a house's What next pane replace each other, and Settings and What next replace each other. `setSelectionOnly` leaves the others be.
  const show = useCallback((pane: { selection?: Selection; pr?: PrTarget; next?: string }) => {
    setSelectionOnly(pane.selection ?? null);
    setPrTarget(pane.pr ?? null);
    setNextCwd(pane.next ?? null);
    if (pane.next !== undefined) setSettings(false);
  }, []);
  const setSelection = useCallback((next: Selection | null) => (next ? show({ selection: next }) : setSelectionOnly(null)), [show]);
  const openPr = useCallback((cwd: string, number: number) => show({ pr: { cwd, number } }), [show]);
  const openNext = useCallback((cwd: string) => show({ next: cwd }), [show]);
  const toggleSettings = useCallback(() => {
    setSettings((open) => !open);
    setNextCwd(null);
  }, []);
  const closeSettings = useCallback(() => setSettings(false), []);
  const closeNext = useCallback(() => setNextCwd(null), []);
  const closePr = useCallback(() => setPrTarget(null), []);
  const onClose = useCallback(() => setSelectionOnly(null), []);
  const lead = selection ? town?.houses.flatMap((house) => house.leads).find((l) => l.id === selection.lead) : undefined;
  const selected = lead && [lead, ...lead.subagents].find((c) => c.id === selection?.id);
  // A terminal lead that left the list stays open as the panel of its ended session; one the State no longer holds either way closes.
  const ended = endedPane(town, selection);
  useEffect(() => {
    if (town && selection && !selected && !ended) setSelectionOnly(null);
  }, [town, selection, selected, ended]);
  const house = lead && town?.houses.find((h) => h.leads.includes(lead));
  const openSession = selected && house ? { id: selected.id, name: selected.name, cwd: house.cwd } : null;
  // The open PR pane follows the town: its PR merged or its house gone closes it.
  const prHouse = prTarget ? town?.houses.find((h) => h.cwd === prTarget.cwd) : undefined;
  const prParcel = prHouse?.parcels?.find((p) => p.number === prTarget?.number);
  const pr = prHouse && prParcel ? { house: prHouse, parcel: prParcel } : null;
  useEffect(() => {
    if (town && prTarget && !pr) setPrTarget(null);
  }, [town, prTarget, pr]);
  // The What next pane follows the town: its house gone closes it.
  const next = nextCwd ? town?.houses.find((h) => h.cwd === nextCwd) : undefined;
  useEffect(() => {
    if (town && nextCwd && !next) setNextCwd(null);
  }, [town, nextCwd, next]);
  /** The open pane's key in the urgency list: a character's `lead/id` or a PR's `<cwd>#<number>`; null with none open. */
  const current = selection ? `${selection.lead}/${selection.id}` : prTarget && `${prTarget.cwd}#${prTarget.number}`;
  // The page's clock, judging every frame by the time it arrives; the pages and their panes take it from here.
  const now = useNow(5000, town);
  const waiting = urgencyList(town, now);
  const fog = townFog(town, lostAt, now);
  const [muted, toggleMute] = useMute();
  /** Opens what an entry stands for: a character's panel, or a PR's pane. Never GitHub. */
  const openWaiting = useCallback((w: Lettered | Entry) => {
    if ("lead" in w) setSelection({ lead: w.lead, id: w.id });
    else openPr(w.cwd, w.number);
  }, [setSelection, openPr]);
  // While the page has lost the server nothing alerts; what the list held before stays "seen", so it doesn't alert again on return.
  const { toasts, drop } = useAlerts(waiting, town !== null && lostAt === null, muted, openWaiting);
  // Every pane goes first: the key sheet, Settings, Morning or the "I had to switch" box would lie over the started session.
  const starts = useStarts(town, useCallback(({ lead, terminal, typed }) => {
    closePanes();
    setSelection({ lead, id: lead, terminal, typed });
  }, [setSelection]));
  return { starts, selection, setSelection, onClose, lead, house, selected, ended, openSession, waiting, fog, now, muted, toggleMute, openWaiting, openPr, pr, closePr, next, openNext, closeNext, settings, toggleSettings, closeSettings, current, toasts, drop, planView };
}

/** The key `#need=<key>` in the page's address names, or null when the address holds none ("" when it can't be decoded). */
function hashedNeed(): string | null {
  const match = /^#need=(.*)$/.exec(location.hash);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    // A malformed link opens nothing: "" is no entry's key, and the hash is still taken off.
    return "";
  }
}

/**
 * Opens, with `open`, the urgency entry `#need=<key>` names: once the first town has arrived, and on each later hash
 * change. Then takes `#need=` off the address (path and query kept); a key `waiting` doesn't hold opens nothing and goes
 * the same way.
 */
export function useNeedLink(town: Town | null, waiting: Entry[], open: (entry: Entry) => void): void {
  const [key, setKey] = useState(hashedNeed);
  useEffect(() => {
    const onHash = () => setKey((before) => hashedNeed() ?? before);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (key === null || !town) return;
    const entry = waiting.find((w) => w.key === key);
    if (entry) open(entry);
    if (hashedNeed() !== null) history.replaceState(null, "", location.pathname + location.search);
    setKey(null);
  }, [key, town, waiting, open]);
}

/**
 * The keys both pages share: Space walks `waiting` (characters and PRs) and M the letters of `town`, from the pane
 * `current` (`lead/id` or `<cwd>#<number>`), each opening with `open`; L loads `flip`, the other page; ? opens the key
 * sheet. Gives the key sheet's state.
 */
export function usePageKeys(town: Town | null, waiting: Entry[], current: string | null, open: (entry: Lettered | Entry) => void, flip: string) {
  useWalk(waiting, current, open);
  useLetterKey(town, current, open);
  useKey("l", () => location.assign(keepApp(flip)));
  return useKeySheet();
}

/** The house `/work.html#<cwd>` names, or "" when the hash isn't a valid encoded folder. */
function hashedHouse(): string {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return "";
  }
}

/** The town page: one house per project, its leads and their subagents, with a list of everyone waiting for you. */
export function App() {
  const [town, restarted, lostAt] = useTown();
  const { starts, selection, setSelection, onClose, lead, house, selected, ended, openSession, waiting, fog, now, muted, toggleMute, openWaiting, openPr, pr, closePr, next, openNext, closeNext, current, toasts, drop, planView } = useSelection(town, lostAt);
  const [sheet, showSheet, hideSheet] = usePageKeys(town, waiting, current, openWaiting, "/");
  useNeedLink(town, waiting, openWaiting);
  // `/work.html#<cwd>` scrolls to that house once the town has listed it.
  const hash = hashedHouse();
  const hasHouse = town?.houses.some((house) => house.cwd === hash) ?? false;
  useEffect(() => {
    if (!hasHouse) return;
    [...document.querySelectorAll<HTMLElement>("section.house")].find((el) => el.title === hash)?.scrollIntoView();
  }, [hasHouse, hash]);
  return (
    <>
      <header>
        <h1>Funtown</h1>
        <a href={keepApp("/")} aria-label="Town" title="Town (L)">🏘️</a>
        <button type="button" aria-label="Key sheet" title="Key sheet (?)" onClick={showSheet}>⌨️</button>
        <button type="button" aria-pressed={muted} onClick={toggleMute}>
          {muted ? "Unmute" : "Mute"}
        </button>
        <NotifyButton />
        <SwitchButton open={openSession} />
        <MorningButton waiting={waiting} town={town} onOpen={openWaiting} />
      </header>
      {fog && <p className="fog" aria-live="polite">{fogLine(fog)}</p>}
      {restarted && (
        <div className="alert" role="alert">
          Funtown restarted; terminals and answers work again after a reload.{" "}
          <button type="button" onClick={() => location.reload()}>Reload</button>
        </div>
      )}
      {town && town.claude.problems.length > 0 && (
        <div className="alert" role="alert" aria-label="Claude version problems">
          <ul>
            {town.claude.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
      <NeedsList waiting={waiting} onOpen={openWaiting} />
      <AddProject />
      {town && town.houses.length === 0 && <p className="empty">No Claude sessions running yet.</p>}
      <main className="town">
        {town?.houses.map((house) => (
          <HouseCard
            key={house.cwd}
            house={house}
            now={now}
            loud={waiting.some((w) => isLoud(w) && w.cwd === house.cwd)}
            cards={town.cards}
            steward={stewardOf(town)}
            open={selection}
            keeping={starts.keeping === house.project}
            onSelect={(leadId, id, review) => setSelection({ lead: leadId, id, review })}
            onNew={() => starts.start({ kind: "lead", project: house.project, path: "/sessions", body: { cwd: house.cwd, step: { row: "new" } } })}
            onNext={() => openNext(house.cwd)}
          />
        ))}
      </main>
      {lead && house && selected && <Panel key={`${lead.id}/${selected.id}`} character={selected} lead={lead} house={house} now={now} keeping={starts.keeping !== null} cards={town?.cards ?? []} closed={town?.closed} more={waiting.some((w) => w.key !== current)} steward={stewardOf(town)} review={selection?.review} withTerminal={selection?.terminal} typed={selection?.typed} onClose={onClose} />}
      {ended && <EndedPanel key={ended.session.sessionId} {...ended} now={now} start={starts.start} keeping={starts.keeping === ended.house.project} onClose={onClose} />}
      {pr && <PrPane key={`${pr.house.cwd}#${pr.parcel.number}`} house={pr.house} parcel={pr.parcel} now={now} onReview={(id, review) => setSelection({ lead: id, id, review })} onClose={closePr} />}
      {next && <WhatNext key={next.cwd} house={next} now={now} start={starts.start} keeping={starts.keeping} planView={planView} onPr={(number) => openPr(next.cwd, number)} onClose={closeNext} />}
      {sheet && <KeySheet onClose={hideSheet} />}
      <Toasts
        toasts={toasts}
        onOpen={(w) => {
          drop(w);
          openWaiting(w);
        }}>
        <StartNotes {...starts} />
      </Toasts>
    </>
  );
}
