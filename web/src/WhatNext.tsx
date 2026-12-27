import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { blankOf, blanksOf, fillPrompt } from "../../server/recommended.ts";
import type { Recipe, Recipes } from "../../server/recipes.ts";
import type { Next } from "../../server/plan.ts";
import { MODELS, type House } from "../../server/types.ts";
import { NoStepNote, StandsLines } from "./HouseStands.tsx";
import { KeyLine, useKeyLine } from "./KeyLine.tsx";
import { useEnterStart } from "./enter-start.ts";
import type { PlanShown } from "./PlanStands.tsx";
import { byKeyboard, inTextBox, paneOf, useKey, useLayer } from "./keys.ts";
import { noStepWords } from "./pane-words.ts";
import type { Failure } from "./post.ts";
import { besideStart, changedWords, enterWaits, fieldMark, followStep, mergedWords, rowWaits, stepSent, tagWords, unmatchedWords, waitWords, type EnterWait, type RecommendedRow } from "./recommended-row.ts";
import { orderRows, ownStart, OWN_LABEL, RUN_LINE, startWait, textWaits, type OwnStart, type Place, type Row, type TextWait } from "./recipes.ts";
import { Starting, type StartRequest } from "./Starts.tsx";
import { funtownToken } from "./token.ts";
import "./what-next.css";

/** What a house card and this pane say after a start that failed with a 500: the likely cause on a first run. */
export const SETUP_HINT = "First time here? Run `claude` once in its Shell tab and accept the trust prompt.";

/** The model choices: the value `/runs` takes ("" is Standard, which adds nothing) and the word shown. */
const CHOICES: (readonly [string, string])[] = [["", "Standard"], ...MODELS.map((m) => [m, m[0].toUpperCase() + m.slice(1)] as const)];

/** The keys that pick the first nine recipes; 0 is the own prompt's. */
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** A row as the pane lists it, named by a `key` that stays its own when rows come above it: what is picked and what React keeps go by it. */
type Keyed = { key: string; row: Row };
const OWN_KEY = "own";
/** The recommended row's, whichever step it shows. */
const NEXT_KEY = "next";
const keyed = (rows: Row[]): Keyed[] => rows.map((row, i) => ({ key: row.kind === "own" ? OWN_KEY : `${i} ${row.recipe.label}`, row }));

/** What the pane has read: the recipes in the file's order, their rows as listed, the phase name the fitting ones fit, the file's `problem` as written and the `file` it read. `readable` once the recipes have been read: not when the request failed, or the file gave none and a problem. */
type Loaded = { recipes: Recipe[]; rows: Keyed[]; readable: boolean; phase?: string; problem?: string; file?: string };

/** What the pane lists until it has read the recipes, and when it can't. */
const NOT_READ: Loaded = { recipes: [], rows: keyed([{ kind: "own" }]), readable: false };

/** Reads `/recipes` and orders its rows for `house` at `now`; a failed read leaves only the own prompt, with the reason as the problem. */
async function load(house: House, now: number): Promise<Loaded> {
  try {
    const reply = await fetch("/recipes", { headers: { "x-funtown-token": funtownToken() } });
    if (!reply.ok) throw new Error(`Funtown answered ${reply.status}`);
    const { recipes, problem, file } = (await reply.json()) as Recipes & { file?: string };
    return { recipes, rows: keyed(orderRows(recipes, house.phase, now)), readable: recipes.length > 0 || !problem, phase: house.phase?.phase, problem, file };
  } catch (err) {
    return { ...NOT_READ, problem: `Couldn't read the recipes: ${(err as Error).message}` };
  }
}

const labelOf = (row: Row): string => (row.kind === "own" ? OWN_LABEL : row.recipe.label);
/** Where a row starts, for its chip: a recipe's own place, or `either` for the own prompt, which the user places. */
const whereOf = (row: Row): "house" | "run" | "either" => (row.kind === "own" ? "either" : row.recipe.where === "house" ? "house" : "run");
const WHERE_WORDS = { house: "in the house", run: "own worktree", either: "in the house or own worktree" };

/** What a row says of the agents it sends, as the file writes them: nothing when the recipe names none. */
function sendsWords(row: Row): string | null {
  const sends = row.kind === "recipe" ? row.recipe.sends : undefined;
  if (!sends) return null;
  return sends.length === 0 ? "sends no agents" : `sends ${sends.join(", ")}`;
}

/** The two choices of a picked row, Run on and Agents on, each a select that starts at Standard. */
function Choice({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="choice">
      {label}{" "}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {CHOICES.map(([model, word]) => <option key={model} value={model}>{word}</option>)}
      </select>
    </label>
  );
}

/** The own row's Where: two buttons, one always pressed (`place`), and a click on either is a choice, the pressed one too. */
function Where({ place, onChoose }: { place: Place; onChoose: (place: Place) => void }) {
  return (
    <div className="where-choice" role="group" aria-label="Where">
      <span>Where</span>
      {(["house", "run"] as const).map((p) => (
        <button key={p} type="button" className="place" aria-pressed={place === p} onClick={() => onChoose(p)}>{WHERE_WORDS[p]}</button>
      ))}
    </div>
  );
}

/** The field of the blank `name`; `next`, on the recommended row, is the step whose file filled it or left it, which the field shows and says. */
function Blank({ name, value, off, next, onChange }: { name: string; value: string; off: boolean; next?: Next; onChange: (value: string) => void }) {
  const id = useId();
  const mark = next && fieldMark(next, name, value);
  return (
    <div className={mark ? `blank ${mark.look}` : "blank"}>
      <label>
        {name}
        <input type="text" data-blank={name} value={value} disabled={off} placeholder={mark?.look === "left" ? `type ${name}` : undefined} aria-describedby={mark && id} onChange={(e) => onChange(e.target.value)} />
      </label>
      {mark && <span id={id}>{mark.words}</span>}
    </div>
  );
}

/** What the user has put in the open row: the blanks typed over, the prompt once `edited` by hand, the own row's place once clicked, and the models. */
type Draft = { typed: Record<string, string>; edited: string | null; place?: Place; model: string; agentsModel: string };
const NO_DRAFT: Draft = { typed: {}, edited: null, model: "", agentsModel: "" };

/** What an open row holds: its fields' `values`, the prompt as `text`, what Start waits on (`waits`) and its `words`, what the own row does, and the `request` a start posts. */
type Content = { values: Record<string, string>; text: string; waits?: TextWait; words?: string; own: OwnStart; request: Omit<StartRequest, "project" | "pane"> };

/**
 * What `row` holds with the user's `draft`. On the recommended row `next` is the step it shows, whose values its fields hold until
 * the user types over them. An empty own prompt starts a plain lead in the house (`/sessions`), a typed one a run or, in the
 * house, a lead with the prompt (`/runs`).
 */
function contentOf(row: Row, next: Next | undefined, { typed, edited, place, model, agentsModel }: Draft, house: House): Content {
  const recipe = row.kind === "recipe" ? row.recipe : null;
  const values = { ...next?.blanks, ...typed };
  const text = edited ?? (recipe ? fillPrompt(recipe.prompt, values, house.cwd) : "");
  const own = ownStart(place, text, house.project);
  const models = { ...(model && { model }), ...(agentsModel && { agentsModel }) };
  const where = recipe ? whereOf(row) : own.place;
  const kind = where === "house" ? "lead" : "run";
  // Where the start came from, for the server's starts log.
  const step = recipe && next ? stepSent(recipe, next, values, text, house.cwd) : { row: recipe ? "other" : "own" };
  const request: Content["request"] =
    !recipe && own.call === "sessions"
      ? { kind, path: "/sessions", body: { cwd: house.cwd, ...models, step } }
      : { kind, path: "/runs", body: { cwd: house.cwd, prompt: text, where, ...models, ...(recipe && { recipe: recipe.label }), step } };
  const waits = recipe ? textWaits(recipe, text) : own.wait === undefined ? undefined : { why: "empty" as const };
  return { values, text, waits, words: recipe ? startWait(recipe, text, edited !== null) : own.wait, own, request };
}

/**
 * The open row's body, showing its `content` and giving what the user changes to `onDraft`: a recipe's fields, prompt and models, or
 * the own prompt's place, and Start. `next` is the recommended row's step; `pending` is a start from this pane, `elsewhere` one of
 * the step from another page, `waiting` the undo window; `cap` shows the Enter key on Start and `beside` stands beside it.
 */
function Picked({ row, next, house, draft, onDraft, content, pending, elsewhere, waiting, keeping, cap, beside, onStart, onCmdEnter }: {
  row: Row; next?: Next; house: House; draft: Draft; onDraft: (draft: Draft) => void; content: Content;
  pending: boolean; elsewhere: boolean; waiting: boolean; keeping: boolean; cap: boolean; beside: string;
  onStart: (byKey: boolean) => void; onCmdEnter: () => void;
}) {
  const recipe = row.kind === "recipe" ? row.recipe : null;
  const { values, text, waits, own } = content;
  const choices = (
    <div className="choices">
      <Choice label="Run on" value={draft.model} onChange={(model) => onDraft({ ...draft, model })} />
      <Choice label="Agents on" value={draft.agentsModel} onChange={(agentsModel) => onDraft({ ...draft, agentsModel })} />
    </div>
  );
  const prompt = (
    <label className="prompt">
      Prompt, sent exactly as shown (edit freely)
      <textarea value={text} rows={recipe ? 7 : 5} onChange={(e) => onDraft({ ...draft, edited: e.target.value })} />
    </label>
  );
  function onKeyDown(e: KeyboardEvent) {
    // Enter that ends a composition (keyCode 229) and a held one start nothing.
    if (e.key !== "Enter" || !e.metaKey || e.repeat || e.nativeEvent.isComposing || e.keyCode === 229 || !inTextBox(e.target)) return;
    e.preventDefault();
    onCmdEnter();
  }
  return (
    <div className="detail" onKeyDown={onKeyDown}>
      {recipe && blanksOf(recipe.prompt).map((name) => (
        <Blank key={name} name={name} value={blankOf(values, name)} off={draft.edited !== null} next={next} onChange={(value) => onDraft({ ...draft, typed: { ...draft.typed, [name]: value } })} />
      ))}
      {!recipe && <Where place={own.place} onChoose={(place) => onDraft({ ...draft, place })} />}
      {!recipe && choices}
      {prompt}
      {recipe && choices}
      <p className="starts">{recipe ? (whereOf(row) === "house" ? `Starts a new lead in ${house.project}'s own folder.` : RUN_LINE) : own.line}</p>
      {waiting ? (
        <div className="act sending" role="status">Starting {labelOf(row)}... <small><kbd>Esc</kbd> to undo</small></div>
      ) : (
        <div className="act">
          <button type="button" className="start" disabled={!pending && !elsewhere && waits !== undefined} aria-disabled={pending || elsewhere || undefined} aria-busy={pending || elsewhere || undefined} onClick={(e) => onStart(byKeyboard(e))}>{elsewhere ? "Starting..." : "Start"}{cap && <kbd aria-hidden="true">Enter</kbd>}</button>
          <span className={`wait${pending || waits === undefined ? " ok" : ""}`}><Starting on={pending} keeping={keeping} />{!pending && !elsewhere && beside}</span>
        </div>
      )}
    </div>
  );
}

/**
 * The What next pane of `house`, shared by both pages: where the house stands, its next step as the first row (`followStep`) or
 * why it has none (`onPr` opens one of its PRs), the recipes file's rows, and the own prompt, which is there before the recipes are
 * read. Once the user touches the pane, the rows, their order and what is in them stay until it closes. `now` is the page's clock,
 * `start` the page's one place for starts, which closes this pane once one worked, and `keeping` the house name of the start
 * that what is typed goes to (`useStarts`). `planShown` is whether the plan's specs show under line 2, kept by the page.
 */
export function WhatNext({ house, now, start, keeping, planShown, onPr, onClose }: { house: House; now: number; planShown: PlanShown; start: (what: StartRequest) => Promise<Failure | null>; keeping: string | null; onPr: (number: number) => void; onClose: () => void }) {
  const box = useLayer("pane", true, onClose);
  const [loaded, setLoaded] = useState<Loaded>(NOT_READ);
  const [chosen, setChosen] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState<Failure | null>(null);
  const [draft, setDraft] = useState(NO_DRAFT);
  const keyLine = useKeyLine();
  const touched = useRef(false);
  const touch = () => void (touched.current = true);
  const { next, recommended } = house;
  const known = JSON.stringify([next?.recipe, next?.blanks, next?.refused, recommended !== undefined]);
  const read = useRef(false);
  useEffect(() => {
    // Once touched, only a first read still counts.
    const settled = () => touched.current && read.current;
    if (settled()) return;
    let current = true;
    void load(house, now).then((l) => {
      if (!current || settled()) return;
      read.current = true;
      setLoaded(l);
    });
    return () => {
      current = false;
    };
    // The house and the clock are those of the moment: the order of the rows then holds while the town changes under it.
  }, [known]);
  // The button that opened the pane must not take the Enter meant for the step.
  useLayoutEffect(() => box.current?.focus(), []);
  // The recipes that come above the own row would push what has the keyboard out of view.
  useLayoutEffect(() => {
    if (box.current?.contains(document.activeElement)) document.activeElement?.scrollIntoView({ block: "nearest" });
  }, [loaded]);
  const before = useRef<RecommendedRow | undefined>(undefined);
  const step = (before.current = loaded.readable ? followStep(before.current, house, loaded.recipes, touched.current, now) : undefined);
  const picked = chosen ?? (step?.open ? NEXT_KEY : null);
  // The step's recipe leaves the other rows, but not while the user has it open there.
  const others = loaded.rows.filter(({ key, row }) => key === picked || row.kind === "own" || row.recipe !== step?.recipe);
  const rows: Keyed[] = step ? [{ key: NEXT_KEY, row: { kind: "recipe", recipe: step.recipe, fits: false } }, ...others] : others;
  const open = rows.find(({ key }) => key === picked);
  const shownStep = picked === NEXT_KEY ? step : undefined;
  const content = open && contentOf(open.row, shownStep?.next, draft, house);
  // For what is done right after a pick is drawn.
  const latest = useRef(content);
  latest.current = content;
  const choose = (key: string) => {
    touch();
    if (picked === key) return;
    setChosen(key);
    setDraft(NO_DRAFT);
    setFailed(null);
    keyLine.clear();
  };
  /** Puts the keyboard in the first blank left of the open row: its field or, in a prompt edited by hand, the blank there, selected. Says whether there was one. */
  const toBlank = (): boolean => {
    const li = box.current?.querySelector("li.on");
    const waits = latest.current?.waits;
    if (waits?.why !== "blank") return false;
    const blank = waits.name;
    const input = [...(li?.querySelectorAll<HTMLInputElement>("[data-blank]") ?? [])].find((el) => el.dataset.blank === blank);
    if (!li || !input) return false;
    if (!input.disabled) input.focus();
    else {
      const prompt = li.querySelector("textarea")!;
      const at = prompt.value.indexOf(`{${blank}}`);
      prompt.setSelectionRange(at, at + blank.length + 2);
      prompt.focus();
    }
    return true;
  };
  /** Says in the key line why a key starts nothing, and does what goes with it: opens a folded step, goes to a blank left. */
  const refuse = (wait: EnterWait) => {
    const words = waitWords(wait, { now, open: picked !== null, edited: draft.edited !== null });
    if (wait.why === "folded") choose(NEXT_KEY);
    if (words) keyLine.say(words);
    if (wait.why === "blank") toBlank();
  };
  const pickRecipe = (key: string) => {
    if (starting) return;
    // Only a row that is open already can have a prompt edited by hand.
    if (picked === key && draft.edited !== null && content?.waits?.why === "blank") return refuse(content.waits);
    // Drawn before the focus moves, and before the next key comes.
    flushSync(() => choose(key));
    if (!toBlank()) box.current?.focus();
  };
  const startFrom = async (what: Omit<StartRequest, "project" | "pane">) => {
    touch();
    setFailed(null);
    setStarting(true);
    setFailed(await start({ ...what, project: house.project, pane: paneOf(box.current) }));
    setStarting(false);
  };
  const onItsWay = starting || Boolean(recommended?.starting);
  const { waiting, stop, cap } = useEnterStart({
    box, request: content?.request, stepChanged: Boolean(shownStep?.changed), refuse, say: keyLine.say, clear: keyLine.clear, touch,
    send: (request) => void startFrom(request),
    waits: (armed) =>
      enterWaits(step, {
        house, now, armed, starting: onItsWay, text: content?.text ?? "",
        recipes: loaded === NOT_READ ? "reading" : loaded.readable ? "read" : "unreadable",
        picked: picked === null ? "none" : shownStep ? "this" : "another",
      }),
  });
  const startNow = (byKey: boolean) => {
    if (!content || content.waits !== undefined || starting || (shownStep && onItsWay)) return;
    keyLine.clear();
    // Out of the field: what is typed after Cmd+Enter is the lead's, and the field goes with the pane.
    if (byKey && content.request.kind === "lead") box.current?.querySelector<HTMLElement>(".start")?.focus();
    void startFrom(content.request);
  };
  const cmdEnter = () => {
    if (!content) return;
    // It sends what waits in the undo window at once: Start is back before it takes the focus.
    if (waiting) flushSync(stop);
    const wait: EnterWait | undefined = shownStep ? rowWaits(shownStep, { now, starting: onItsWay, open: true, text: content.text })
      : starting ? { why: "starting" }
      : content.waits;
    if (wait) refuse(wait);
    else startNow(true);
  };
  DIGITS.forEach((digit, i) => useKey(digit, () => pickRecipe(rows[i].key), rows[i]?.row.kind === "recipe"));
  useKey("0", () => {
    if (starting) return;
    // Drawn before the focus moves, and before the next key comes.
    flushSync(() => choose(OWN_KEY));
    const own = box.current?.querySelector("li.on");
    const goal = own?.querySelector<HTMLElement>(".start:enabled") ?? own?.querySelector("textarea");
    goal?.focus();
    // Focus alone scrolls nothing when it is there already.
    goal?.scrollIntoView({ block: "nearest" });
  });
  const fitting = others.filter(({ row }) => row.kind === "recipe" && row.fits).length;
  /** Where the other rows begin in the whole list. */
  const first = step ? 1 : 0;
  const unmatched = loaded.readable && !step && next;
  const noStep = loaded.readable && !step ? noStepWords(house, now) : undefined;
  /** The row at `i` of the whole list; `shown` is the step of the recommended one. */
  const item = ({ key, row }: Keyed, i: number, shown?: RecommendedRow) => {
    const tags = shown && tagWords(shown, now);
    const merged = shown && mergedWords(shown, house.lastMerged);
    const sends = sendsWords(row);
    const digit = row.kind === "own" ? "0" : DIGITS[i];
    return (
      <li key={key} className={picked === key ? "on" : undefined} onFocus={touch}>
        <button type="button" className="pick" aria-expanded={picked === key} aria-disabled={(starting && picked !== key) || undefined} onMouseDown={(e) => starting && picked !== key && e.preventDefault()} onClick={() => (row.kind === "recipe" ? pickRecipe(key) : !starting && choose(key))}>
          {digit && <kbd>{digit}</kbd>} <span className="label">{labelOf(row)}</span>{" "}
          {tags && <span className="tags"><span className={tags.tag === "next step" ? "tag" : "tag past"}>{tags.tag}</span>{tags.also && ` ${tags.also}`}{picked !== key && recommended?.starting && " Starting..."} </span>}
          <span className="meta">
            <span className={`where ${whereOf(row)}`}>{WHERE_WORDS[whereOf(row)]}</span>
            {sends && <> {sends}</>}
          </span>
        </button>
        {shown?.next.why && <p className="why">{shown.next.why}</p>}
        {merged && <p className="behind">{merged}</p>}
        {shown?.changed && <p className="behind">{changedWords(shown.changed)}</p>}
        {picked === key && content && (
          <Picked
            row={row} next={shown?.next} house={house} draft={draft} onDraft={setDraft} content={content}
            pending={starting} elsewhere={Boolean(shown && !starting && recommended?.starting)} waiting={waiting !== null} keeping={keeping === house.project}
            cap={Boolean(shown) && cap} beside={shown ? besideStart(shown, { text: content.text, edited: draft.edited !== null, now }) : content.words ?? "Cmd+Enter in a field starts too"}
            onStart={startNow} onCmdEnter={cmdEnter}
          />
        )}
        {picked === key && failed && (
          <div className="detail">
            <p role="alert" className="error">{failed.message}</p>
            {failed.status === 500 && <p className="hint">{SETUP_HINT}</p>}
          </div>
        )}
      </li>
    );
  };
  return (
    <aside ref={box} tabIndex={-1} className="panel what-next" role="dialog" aria-label={`What next in ${house.project}`}>
      <button type="button" className="close" aria-label="Close" onClick={onClose}>✕</button>
      <h2>What next in {house.project}</h2>
      <StandsLines house={house} now={now} planShown={planShown} />
      <KeyLine text={keyLine.text} />
      {(step || unmatched || noStep) && (
        <>
          <h3>Recommended</h3>
          {step && <ol>{item(rows[0], 0, step)}</ol>}
          {unmatched && <p className="unmatched">{unmatchedWords(unmatched.recipe, loaded.file ?? "your recipes file")}</p>}
          {noStep && <NoStepNote noStep={noStep} onPr={onPr} />}
        </>
      )}
      {fitting > 0 && (
        <>
          <h3>Fits {loaded.phase} now</h3>
          <ol>{others.slice(0, fitting).map((row, i) => item(row, first + i))}</ol>
        </>
      )}
      {(fitting > 0 || step || unmatched || noStep) && <h3>Other steps</h3>}
      {/* One list with or without the headings, so the own row stays the same element when the recipes come. */}
      <ol>{others.slice(fitting).map((row, i) => item(row, first + fitting + i))}</ol>
      {loaded.problem && <p className="problem">{loaded.problem}</p>}
      <p className="from">From {loaded.file ?? "your recipes file"}, written by you or your workflow.{next && ` The next step is from ${house.project}'s phase file.`}</p>
    </aside>
  );
}
