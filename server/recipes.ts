import { statSync } from "node:fs";
import { readIfExists } from "./files.ts";
import { isObject } from "./json.ts";
import { MAX_LABEL } from "./plan.ts";

const MAX_PROMPT = 16 * 1024;

/** What is wrong with `prompt`, worded to follow "The prompt ", or undefined when it can start a run: empty, over 16 KB, or starting with `-` (it would read as an option). */
export function promptProblem(prompt: string): string | undefined {
  if (prompt.trim() === "") return "is empty";
  if (Buffer.byteLength(prompt) > MAX_PROMPT) return "is over 16 KB";
  if (prompt.startsWith("-")) return "can't start with -";
  return undefined;
}

/** One recipe of the recipes file, as `GET /recipes` gives it. */
export type Recipe = {
  label: string;
  prompt: string;
  /** Where it starts; absent means "run" (its own worktree). */
  where?: "house" | "run";
  /** Phase names it fits. */
  phases?: string[];
  /** The agents it says it sends, shown as written. */
  sends?: string[];
};

/** What `GET /recipes` answers: the recipes that passed, and `problem` naming what was dropped or why none could be read. */
export type Recipes = { recipes: Recipe[]; problem?: string };

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string");

/** The recipes in the text of the file `file`, from which unreadable parts and entries are left out and named in `problem`; `file` only words the problem. Pure. */
export function parseRecipes(text: string, file: string): Recipes {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return { recipes: [], problem: `${file} isn't JSON: ${(err as Error).message}` };
  }
  if (!isObject(json) || !Array.isArray(json.recipes)) {
    return { recipes: [], problem: `${file} isn't an object with a "recipes" list.` };
  }
  const recipes: Recipe[] = [];
  const notes: string[] = [];
  json.recipes.forEach((entry: unknown, i) => {
    const at = `recipe ${i + 1}:`;
    if (!isObject(entry)) {
      notes.push(`${at} dropped, it isn't an object`);
      return;
    }
    const { label, prompt, where, phases, sends } = entry;
    const name = typeof label === "string" ? label.trim() : "";
    const wrong = typeof prompt === "string" ? promptProblem(prompt) : "is empty";
    if (name.length < 1 || name.length > MAX_LABEL) {
      notes.push(`${at} dropped, its label isn't 1 to ${MAX_LABEL} characters`);
    } else if (typeof prompt !== "string" || wrong) {
      notes.push(`${at} dropped, its prompt ${wrong}`);
    } else if (where !== undefined && where !== "house" && where !== "run") {
      notes.push(`${at} dropped, its where isn't "house" or "run"`);
    } else {
      const recipe: Recipe = { label: name, prompt };
      if (where !== undefined) recipe.where = where;
      for (const [field, value] of [["phases", phases], ["sends", sends]] as const) {
        if (value === undefined) continue;
        if (isStrings(value)) recipe[field] = value;
        else notes.push(`${at} ${field} dropped, not a list of strings`);
      }
      recipes.push(recipe);
    }
  });
  return notes.length === 0 ? { recipes } : { recipes, problem: `${file}: ${notes.join("; ")}.` };
}

/** The recipes in the file at `path`, read fresh, with `file` naming it; no file gives no recipes and no problem, one that can't be read gives a problem. */
export function readRecipes(path: string): Recipes & { file: string } {
  let text: string | undefined;
  try {
    // A pipe would hold the whole server until something is written to it.
    if (statSync(path, { throwIfNoEntry: false })?.isFile() === false) throw new Error("not a regular file");
    text = readIfExists(path);
  } catch (err) {
    return { recipes: [], problem: `Couldn't read ${path}: ${(err as Error).message}`, file: path };
  }
  return { ...(text === undefined ? { recipes: [] } : parseRecipes(text, path)), file: path };
}

/** Follows the recipes file at `path` for the server; with no path there are no recipes. */
export function followRecipes(path: string | undefined) {
  // the time and size of the file at the last read, and whether that read gave its recipes
  let seen: string | undefined;
  let readable = true;
  // what the file held when it was last read well; undefined until then
  let good: Recipe[] | undefined = path === undefined ? [] : undefined;
  const read = (file: string) => {
    const { recipes, problem } = readRecipes(file);
    readable = recipes.length > 0 || problem === undefined;
    if (readable) good = recipes;
    // What kept it from being read may go without the file changing, so the next poll reads it again.
    else seen = undefined;
  };
  const stampOf = (file: string): string | undefined => {
    try {
      const stat = statSync(file, { throwIfNoEntry: false });
      return stat ? `${stat.mtimeMs} ${stat.size}` : "no file";
    } catch {
      return undefined; // the read says what is wrong
    }
  };
  return {
    /** The recipes for a poll, none when the file can't be read; it is read only when its time or size changed. */
    poll(): Recipe[] {
      const stamp = path && stampOf(path);
      if (path && (stamp === undefined || stamp !== seen)) {
        seen = stamp;
        read(path);
      }
      return (readable && good) || [];
    },
    /** The recipes for a start: read fresh, or, when the file can't be read, as it was last read well; undefined when it never was. */
    now(): Recipe[] | undefined {
      if (path) read(path);
      return good;
    },
  };
}
