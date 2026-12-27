/** Whether a house's next step is one of the user's recipes, on its way and started, as the State's `House.recommended` says it. */

import { readRecipes, type Recipe } from "./recipes.ts";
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
 * `changed` runs when a start of a recommended row begins or ends.
 */
export function createKnownSteps({ recipes: path, starts, changed }: { recipes: string | undefined; starts: StartsLog; changed: () => void }) {
  // the recipes file's recipes at the last poll; empty while no house has a next step
  let recipes: Recipe[] = [];
  // the house folders where a start of the recommended row waits for `claude`
  const starting = new Set<string>();
  return {
    /** Whether a start of the recommended row waits for `claude` in the house at `cwd`. */
    isStarting: (cwd: string): boolean => starting.has(cwd),

    /** Notes that such a start begins in the house at `cwd`, and gives what ends it. */
    begin(cwd: string): () => void {
      starting.add(cwd);
      changed();
      return () => {
        starting.delete(cwd);
        changed();
      };
    },

    /**
     * Takes the houses as they stand, at each poll: reads the recipes file while one of them has a next step, and ends each
     * start since which its house's plan moved.
     */
    poll(houses: (HouseNow & { cwd: string })[]): void {
      recipes = path && houses.some((h) => h.next) ? readRecipes(path).recipes : [];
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
