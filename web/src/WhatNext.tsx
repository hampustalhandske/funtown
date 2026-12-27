import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { blankOf, blanksOf, fillPrompt } from "../../server/recommended.ts";
import type { Recipe, Recipes } from "../../server/recipes.ts";
import type { Next } from "../../server/plan.ts";
import { MODELS, type House } from "../../server/types.ts";
import { NoStepNote, StandsLines } from "./HouseStands.tsx";
import { byKeyboard, paneOf, useKey, useLayer } from "./keys.ts";
import { noStepWords } from "./pane-words.ts";
import type { Failure } from "./post.ts";
import { changedWords, fieldMark, followStep, mergedWords, stepSent, tagWords, unmatchedWords, type RecommendedRow } from "./recommended-row.ts";
import { orderRows, ownStart, OWN_LABEL, RUN_LINE, startWait, type Place, type Row } from "./recipes.ts";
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
        <input type="text" value={value} disabled={off} placeholder={mark?.look === "left" ? `type ${name}` : undefined} aria-describedby={mark && id} onChange={(e) => onChange(e.target.value)} />
      </label>
      {mark && <span id={id}>{mark.words}</span>}
    </div>
  );
}

/**
 * The open row's body. A recipe: one field per blank, the prompt (the fields fill it until it is edited by hand, then they grey),
 * Run on and Agents on, where it starts, and Start. The own prompt: Where, Run on, Agents on, the prompt, the line that says what Start does, and Start;
 * an empty prompt starts a plain lead in the house (`/sessions`), a typed one a run or, in the house, a lead with the prompt (`/runs`).
 * A new pick mounts this again, so everything starts afresh. Start hands `onStart` what to post; while that is `pending` Start keeps the focus,
 * says "Starting..." (and, with `keeping`, that what is typed goes to the lead) and takes no second press, and after a failure everything is kept.
 * On the recommended row `next` is the step it shows, whose values its fields hold until the user types over them, and with `elsewhere`, a start of
 * the step on its way from another page, Start reads "Starting..." and starts nothing.
 */
function Picked({ row, next, house, pending, elsewhere, keeping, onStart }: { row: Row; next?: Next; house: House; pending: boolean; elsewhere: boolean; keeping: boolean; onStart: (what: Omit<StartRequest, "project" | "pane">) => void }) {
  const recipe = row.kind === "recipe" ? row.recipe : null;
  const [typed, setTyped] = useState<Record<string, string>>({});
  const values = { ...next?.blanks, ...typed };
  const [edited, setEdited] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Place | undefined>(undefined);
  const [model, setModel] = useState("");
  const [agentsModel, setAgentsModel] = useState("");
  const text = edited ?? (recipe ? fillPrompt(recipe.prompt, values, house.cwd) : "");
  const startButton = useRef<HTMLButtonElement>(null);
  const own = ownStart(chosen, text, house.project);
  const wait = recipe ? startWait(recipe, text) : own.wait;
  function start(byKey: boolean) {
    if (wait !== undefined || pending || elsewhere) return;
    const models = { ...(model && { model }), ...(agentsModel && { agentsModel }) };
    const where = recipe ? whereOf(row) : own.place;
    const kind = where === "house" ? "lead" : "run";
    // Where the start came from, for the server's starts log.
    const step = recipe && next ? stepSent(recipe, next, values, text, house.cwd) : { row: recipe ? "other" : "own" };
    // Out of the prompt: what is typed after Cmd+Enter is the lead's, and the prompt goes with the pane.
    if (byKey && kind === "lead") startButton.current?.focus();
    onStart(
      !recipe && own.call === "sessions"
        ? { kind, path: "/sessions", body: { cwd: house.cwd, ...models, step } }
        : { kind, path: "/runs", body: { cwd: house.cwd, prompt: text, where, ...models, ...(recipe && { recipe: recipe.label }), step } },
    );
  }
  const choices = (
    <div className="choices">
      <Choice label="Run on" value={model} onChange={setModel} />
      <Choice label="Agents on" value={agentsModel} onChange={setAgentsModel} />
    </div>
  );
  const prompt = (
    <label className="prompt">
      Prompt, sent exactly as shown (edit freely)
      <textarea
        value={text}
        rows={recipe ? 7 : 5}
        onChange={(e) => setEdited(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.metaKey) {
            e.preventDefault();
            start(true);
          }
        }}
      />
    </label>
  );
  return (
    <div className="detail">
      {recipe && blanksOf(recipe.prompt).map((name) => (
        <Blank key={name} name={name} value={blankOf(values, name)} off={edited !== null} next={next} onChange={(value) => setTyped({ ...typed, [name]: value })} />
      ))}
      {!recipe && <Where place={own.place} onChoose={setChosen} />}
      {!recipe && choices}
      {prompt}
      {recipe && choices}
      <p className="starts">{recipe ? (whereOf(row) === "house" ? `Starts a new lead in ${house.project}'s own folder.` : RUN_LINE) : own.line}</p>
      <div className="act">
        <button type="button" ref={startButton} className="start" disabled={!pending && !elsewhere && wait !== undefined} aria-disabled={pending || elsewhere || undefined} aria-busy={pending || elsewhere || undefined} onClick={(e) => start(byKeyboard(e))}>{elsewhere ? "Starting..." : "Start"}</button>
        <span className={`wait${pending || wait === undefined ? " ok" : ""}`}><Starting on={pending} keeping={keeping} />{!pending && !elsewhere && (wait ?? "Cmd+Enter in the prompt starts too")}</span>
      </div>
    </div>
  );
}

/**
 * The What next pane of `house`, shared by both pages (a `pane` layer: Esc closes it): two lines on where the house
 * stands, under "Recommended" the project's next step as the first row (`followStep`, listed nowhere else), a note when its label
 * matches no recipe, or why a plan has none (with its open PRs, which `onPr` opens), the rows of the
 * recipes file (read each time the pane opens) with the house's phase put first, then "Your own prompt", which is there at once and
 * keeps what was typed and chosen in it when the recipes come above it. Outside typing places keys 1 to 9 pick a recipe, and
 * 0 picks the own prompt and puts the keyboard on its Start, or in its prompt while Start waits for one. `now` is the
 * page's clock, which judges the phase file's age. Until the user touches the pane (picks a row, has the keyboard in one, or starts)
 * the recommended row is the house's as it is now, and the recipes are read again when the step changes or the server comes to know it or not;
 * from then on, until the pane closes, the row, what is in it and the order of the rows stay. A start goes to `start`, the
 * page's one place for them, which closes this pane once it worked, if it is still open. While one is on its way no other
 * row can be picked; a failure shows its reason under the row, with the setup hint after a 500, until the next start or pick. `keeping` is the
 * house name of the start that what is typed goes to (`useStarts`).
 */
export function WhatNext({ house, now, start, keeping, onPr, onClose }: { house: House; now: number; start: (what: StartRequest) => Promise<Failure | null>; keeping: string | null; onPr: (number: number) => void; onClose: () => void }) {
  const box = useLayer("pane", true, onClose);
  const [loaded, setLoaded] = useState<Loaded>(NOT_READ);
  const [chosen, setChosen] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState<Failure | null>(null);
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
  const pick = (key: string) => {
    if (starting) return;
    touch();
    if (picked === key) return;
    setChosen(key);
    setFailed(null);
  };
  const startFrom = async (what: Omit<StartRequest, "project" | "pane">) => {
    touch();
    setFailed(null);
    setStarting(true);
    setFailed(await start({ ...what, project: house.project, pane: paneOf(box.current) }));
    setStarting(false);
  };
  DIGITS.forEach((digit, i) => useKey(digit, () => pick(rows[i].key), rows[i]?.row.kind === "recipe"));
  useKey("0", () => {
    if (starting) return;
    // Drawn before the focus moves, and before the next key comes.
    flushSync(() => pick(OWN_KEY));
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
        <button type="button" className="pick" aria-expanded={picked === key} aria-disabled={(starting && picked !== key) || undefined} onMouseDown={(e) => starting && picked !== key && e.preventDefault()} onClick={() => pick(key)}>
          {digit && <kbd>{digit}</kbd>} <span className="label">{labelOf(row)}</span>{" "}
          {tags && <span className="tags"><span className={tags.tag === "next step" ? "tag" : "tag past"}>{tags.tag}</span>{tags.also && ` ${tags.also}`} </span>}
          <span className="meta">
            <span className={`where ${whereOf(row)}`}>{WHERE_WORDS[whereOf(row)]}</span>
            {sends && <> {sends}</>}
          </span>
        </button>
        {shown?.next.why && <p className="why">{shown.next.why}</p>}
        {merged && <p className="behind">{merged}</p>}
        {shown?.changed && <p className="behind">{changedWords(shown.changed)}</p>}
        {picked === key && <Picked row={row} next={shown?.next} house={house} pending={starting} elsewhere={Boolean(shown && !starting && recommended?.starting)} keeping={keeping === house.project} onStart={(what) => void startFrom(what)} />}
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
    <aside ref={box} className="panel what-next" role="dialog" aria-label={`What next in ${house.project}`}>
      <button type="button" className="close" aria-label="Close" onClick={onClose}>✕</button>
      <h2>What next in {house.project}</h2>
      <StandsLines house={house} now={now} />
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
