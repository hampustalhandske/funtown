import { useEffect, useState } from "react";
import type { Recipes } from "../../server/recipes.ts";
import { MODELS, type House } from "../../server/types.ts";
import { useKey, useLayer } from "./keys.ts";
import { blanksOf, fillPrompt, orderRows, OWN_LABEL, startWait, type Row } from "./recipes.ts";
import { funtownToken } from "./token.ts";
import "./what-next.css";

/** What a house card and this pane say after a start that failed with a 500: the likely cause on a first run. */
export const SETUP_HINT = "First time here? Run `claude` once in its Shell tab and accept the trust prompt.";

/** The model choices: the value `/runs` takes ("" is Standard, which adds nothing) and the word shown. */
const CHOICES: (readonly [string, string])[] = [["", "Standard"], ...MODELS.map((m) => [m, m[0].toUpperCase() + m.slice(1)] as const)];

/** The keys that pick the first nine rows. */
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** What the pane lists: the rows in their order, the phase name the fitting ones fit, the file's `problem` as written and the `file` it read. */
type Loaded = { rows: Row[]; phase?: string; problem?: string; file?: string };

/** Reads `/recipes` and orders its rows for `house` at `now`; a failed read leaves only the own prompt, with the reason as the problem. */
async function load(house: House, now: number): Promise<Loaded> {
  try {
    const reply = await fetch("/recipes", { headers: { "x-funtown-token": funtownToken() } });
    if (!reply.ok) throw new Error(`Funtown answered ${reply.status}`);
    const { recipes, problem, file } = (await reply.json()) as Recipes & { file?: string };
    return { rows: orderRows(recipes, house.phase, now), phase: house.phase?.phase, problem, file };
  } catch (err) {
    return { rows: orderRows([], undefined, now), problem: `Couldn't read the recipes: ${(err as Error).message}` };
  }
}

const labelOf = (row: Row): string => (row.kind === "own" ? OWN_LABEL : row.recipe.label);
const whereOf = (row: Row): "house" | "run" => (row.kind === "recipe" && row.recipe.where === "house" ? "house" : "run");

/** What a row says of the agents it sends, as the file writes them: nothing when the recipe names none. */
function sendsWords(row: Row): string | null {
  const sends = row.kind === "recipe" ? row.recipe.sends : undefined;
  if (!sends) return null;
  return sends.length === 0 ? "sends no agents" : `sends ${sends.join(", ")}`;
}

/** The two choices of the picked recipe, Run on and Agents on, each a select that starts at Standard. */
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

/**
 * The open row's body: one field per blank, the prompt (the fields fill it until it is edited by hand, then they grey),
 * Run on and Agents on (not for the own prompt), where it starts, and Start. A new pick mounts this again, so
 * everything starts afresh. `onStarted` runs once `/runs` answered 201; a failure shows its reason (with the setup hint after a 500) and keeps everything.
 */
function Picked({ row, house, onStarted }: { row: Row; house: House; onStarted: () => void }) {
  const recipe = row.kind === "recipe" ? row.recipe : null;
  const [values, setValues] = useState<Record<string, string>>({});
  const [edited, setEdited] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [agentsModel, setAgentsModel] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; setup: boolean } | null>(null);
  const text = edited ?? (recipe ? fillPrompt(recipe.prompt, values, house.cwd) : "");
  const wait = startWait(row, text);
  async function start() {
    if (wait !== undefined || pending) return;
    setPending(true);
    setError(null);
    const body = { cwd: house.cwd, prompt: text, where: whereOf(row), ...(model && { model }), ...(agentsModel && { agentsModel }), ...(recipe && { recipe: recipe.label }) };
    try {
      const reply = await fetch("/runs", { method: "POST", headers: { "content-type": "application/json", "x-funtown-token": funtownToken() }, body: JSON.stringify(body) });
      if (reply.status === 201) return onStarted();
      setError({ message: (await reply.text()) || `Request failed (${reply.status}).`, setup: reply.status === 500 });
    } catch {
      setError({ message: "Couldn't reach Funtown.", setup: false });
    }
    setPending(false);
  }
  return (
    <div className="detail">
      {recipe && blanksOf(recipe.prompt).map((name) => (
        <label key={name} className="blank">
          {name}
          <input type="text" value={values[name] ?? ""} disabled={edited !== null} onChange={(e) => setValues({ ...values, [name]: e.target.value })} />
        </label>
      ))}
      <label className="prompt">
        Prompt, sent exactly as shown (edit freely)
        <textarea
          value={text}
          rows={recipe ? 7 : 5}
          onChange={(e) => setEdited(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.metaKey) {
              e.preventDefault();
              void start();
            }
          }}
        />
      </label>
      {recipe && (
        <div className="choices">
          <Choice label="Run on" value={model} onChange={setModel} />
          <Choice label="Agents on" value={agentsModel} onChange={setAgentsModel} />
        </div>
      )}
      <p className="starts">{whereOf(row) === "house" ? `Starts a new lead in ${house.project}'s own folder.` : "Starts a run in its own worktree."}</p>
      <div className="act">
        <button type="button" className="start" disabled={pending || wait !== undefined} onClick={() => void start()}>Start</button>
        <span className={`wait${wait === undefined ? " ok" : ""}`}>{wait ?? "Cmd+Enter in the prompt starts too"}</span>
      </div>
      {error && <p role="alert" className="error">{error.message}</p>}
      {error?.setup && <p className="hint">{SETUP_HINT}</p>}
    </div>
  );
}

/**
 * The What next pane of `house`, shared by both pages (a `pane` layer: Esc closes it): the rows of the recipes file
 * (read each time the pane opens) with the house's phase put first, then "Your own prompt". Keys 1 to 9 pick a row
 * outside typing places while it is open. `now` is the page's clock, which judges the phase file's age; the rows keep the
 * order they were opened in. A start that worked calls `onClose`.
 */
export function WhatNext({ house, now, onClose }: { house: House; now: number; onClose: () => void }) {
  useLayer("pane", true, onClose);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    let current = true;
    void load(house, now).then((l) => current && setLoaded(l));
    return () => {
      current = false;
    };
    // Read once, when the pane opens; the order then holds while the town changes under it.
  }, []);
  const rows = loaded?.rows ?? [];
  const pick = (i: number) => setPicked((open) => (open === i ? open : i));
  DIGITS.forEach((key, i) => useKey(key, () => pick(i), i < rows.length));
  const fitting = rows.filter((r) => r.kind === "recipe" && r.fits).length;
  const item = (row: Row, i: number) => {
    const sends = sendsWords(row);
    return (
      <li key={i} className={picked === i ? "on" : undefined}>
        <button type="button" className="pick" aria-expanded={picked === i} onClick={() => pick(i)}>
          {i < DIGITS.length && <kbd>{i + 1}</kbd>} <span className="label">{labelOf(row)}</span>{" "}
          <span className="meta">
            <span className={`where ${whereOf(row)}`}>{whereOf(row) === "house" ? "in the house" : "own worktree"}</span>
            {sends && <> {sends}</>}
          </span>
        </button>
        {picked === i && <Picked row={row} house={house} onStarted={onClose} />}
      </li>
    );
  };
  return (
    <aside className="panel what-next" role="dialog" aria-label={`What next in ${house.project}`}>
      <button type="button" className="close" aria-label="Close" onClick={onClose}>✕</button>
      <h2>What next in {house.project}</h2>
      {loaded && fitting > 0 ? (
        <>
          <h3>Fits {loaded.phase} now</h3>
          <ol>{rows.slice(0, fitting).map((row, i) => item(row, i))}</ol>
          <h3>Other steps</h3>
          <ol>{rows.slice(fitting).map((row, i) => item(row, fitting + i))}</ol>
        </>
      ) : (
        <ol>{rows.map(item)}</ol>
      )}
      {loaded?.problem && <p className="problem">{loaded.problem}</p>}
      <p className="from">From {loaded?.file ?? "your recipes file"}, written by you or your workflow.</p>
    </aside>
  );
}
