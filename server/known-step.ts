/** Whether a house's next step is one of the user's recipes, on its way and started, as the State's `House.recommended` says it. */

import { followRecipes, type Recipe } from "./recipes.ts";
import { matchRecipe, planMoved, startedAt, type HouseNow } from "./recommended.ts";
import type { StartsLog } from "./starts.ts";
import type { House } from "./types.ts";

/** The short ids of the sessions still at work: the lead or one of its subagents works, asks or is stuck. One whose turn has ended is not. */
export const atWork = (houses: House[]): Set<string> =>
  new Set(
    houses
      .flatMap((h) => h.leads)
      .filter((lead) => [lead, ...lead.subagents].some((c) => c.stage === "working" || (c.stage === "needs_you" && c.needs !== "turn ended")))
      .flatMap((lead) => lead.shortId ?? []),
  );

/**
 * Follows the houses' next steps; `recipes` is the recipes file's path, none meaning no recipes, `starts` the starts log.
 * A start of a recommended row is on its way for `lapseMs` at most, so a `claude` that never answers can't lock a house's step.
 * `changed` runs when one begins or ends.
 */
export function createKnownSteps({ recipes: path, starts, lapseMs, changed }: { recipes: string | undefined; starts: StartsLog; lapseMs: number; changed: () => void }) {
  const file = followRecipes(path);
  // the recipes file's recipes at the last poll; empty while no house has a next step
  let recipes: Recipe[] = [];
  // house folder -> what ends the start of the recommended row that waits for `claude` there
  const starting = new Map<string, () => void>();
  return {
    /** Whether a start of the recommended row waits for `claude` in the house at `cwd`. */
    isStarting: (cwd: string): boolean => starting.has(cwd),

    /** The recipes a start is judged by: the file's as it is now, else as it was last read well; undefined when it never was. */
    recipesNow: file.now,

    /**
     * Notes that such a start begins in the house at `cwd`, and gives what ends it. After `lapseMs` it ends by itself, once
     * `lapsed` has run.
     */
    begin(cwd: string, lapsed: () => void): () => void {
      const end = () => {
        clearTimeout(lapse);
        // One that has lapsed leaves a later start in the house alone.
        if (starting.get(cwd) === end) starting.delete(cwd);
        changed();
      };
      const lapse = setTimeout(() => {
        lapsed();
        end();
      }, lapseMs).unref();
      starting.set(cwd, end);
      try {
        changed();
      } catch (err) {
        clearTimeout(lapse);
        starting.delete(cwd);
        throw err;
      }
      return end;
    },

    /**
     * Takes the houses as they stand, at each poll: reads the recipes file, if it changed, while one of them has a next step,
     * and ends each start since which its house's plan moved.
     */
    poll(houses: (HouseNow & { cwd: string })[]): void {
      recipes = houses.some((h) => h.next) ? file.poll() : [];
      for (const house of houses) for (const start of starts.startsIn(house.cwd)) if (!start.over && planMoved(start, house)) starts.over(start);
    },

    /** The house's `recommended`, or undefined when its next step matches no recipe; `working` are the sessions still `atWork`. */
    of(house: House, working: ReadonlySet<string>): House["recommended"] {
      const match = house.next && matchRecipe(recipes, house.next.recipe);
      if (!match) return undefined;
      const started = startedAt(starts.startsIn(house.cwd), match.prompt, house, working);
      return { ...(started === undefined ? {} : { started }), ...(starting.has(house.cwd) ? { starting: true } : {}) };
    },
  };
}
