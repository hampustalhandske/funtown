import { readIfExists } from "./files.ts";
import { isObject } from "./json.ts";

const MAX_LABEL = 60;
const MAX_PROMPT = 16 * 1024;

/**
 * One recipe of the recipes file. The page mirrors this shape in `web/src/recipes.ts`.
 * An absent `where` stays absent and means "run".
 */
export type Recipe = {
  label: string;
  prompt: string;
  where?: "house" | "run";
  phases?: string[];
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
    if (name.length < 1 || name.length > MAX_LABEL) {
      notes.push(`${at} dropped, its label isn't 1 to ${MAX_LABEL} characters`);
    } else if (typeof prompt !== "string" || prompt.trim() === "") {
      notes.push(`${at} dropped, its prompt is empty`);
    } else if (Buffer.byteLength(prompt) > MAX_PROMPT) {
      notes.push(`${at} dropped, its prompt is over 16 KB`);
    } else if (prompt.startsWith("-")) {
      notes.push(`${at} dropped, its prompt starts with -`);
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

/** The recipes in the file at `path`, read fresh; no file gives no recipes and no problem, one that can't be read gives a problem. */
export function readRecipes(path: string): Recipes {
  let text: string | undefined;
  try {
    text = readIfExists(path);
  } catch (err) {
    return { recipes: [], problem: `Couldn't read ${path}: ${(err as Error).message}` };
  }
  return text === undefined ? { recipes: [] } : parseRecipes(text, path);
}
