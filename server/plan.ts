/**
 * A project's plan and next step as its phase file names them, and the rules the server and the page share about them.
 * Pure: no clock, no files, no Node imports, because the page bundles it.
 */

/** The most characters a recipe's label (and the recipe name `/runs` is given) may have. */
export const MAX_LABEL = 60;

/** A blank's name, as a recipe's prompt writes it between braces: the source of a pattern, lowercase letters, digits and hyphens, starting with a letter. */
export const BLANK_NAME = "[a-z][a-z0-9-]*";

/** The most blanks a next step, or a start's `step`, may carry. */
export const MAX_BLANKS = 8;

const WHOLE_BLANK_NAME = new RegExp(`^${BLANK_NAME}$`);
/** Whether `name` is a blank's name of at most 64 characters, the most a next step or a start's `step` may name one by. */
export const isBlankName = (name: string): boolean => name.length <= 64 && WHOLE_BLANK_NAME.test(name);

/** Where one spec of a plan stands, in the project's own word: not written, spec written, building, PR open, merged, dropped. */
export const SPEC_STATES = ["todo", "written", "building", "review", "merged", "dropped"] as const;
export type SpecState = (typeof SPEC_STATES)[number];

/** The stretch a project is working through: its specs in order. A spec whose state the file lacks, or names in an unknown word, has none. `at` is when the file was last written (ms). */
export type Plan = { name: string; specs: { name: string; slug?: string; state?: SpecState }[]; at: number };

/**
 * The step a project names for what comes next: the label of a recipe, trimmed but otherwise as written (`oneLine` it to
 * show it), the short values for that recipe's blanks, and why, in one line. `refused` names the blanks whose value was no
 * short value. A blank may be called `constructor`, so read `blanks` by its own keys. `at` is when the file was last written (ms).
 */
export type Next = { recipe: string; blanks?: Record<string, string>; why?: string; refused?: string[]; at: number };

/** Whether `value` is a short value, the only kind a blank or a slug takes: 1 to 64 letters, digits, `.`, `_` and `-`, not starting with `.` or `-`, with no `..`. */
export const isShortValue = (value: unknown): value is string => typeof value === "string" && /^(?!.*\.\.)\w[\w.-]{0,63}$/.test(value);

/** The index of the plan's current spec, the first not merged or dropped (one with no state counts as neither); undefined when none is left. */
export function currentSpec(plan: Plan): number | undefined {
  const i = plan.specs.findIndex((s) => s.state !== "merged" && s.state !== "dropped");
  return i < 0 ? undefined : i;
}

/** Whether every spec of the plan is merged or dropped. */
export const planDone = (plan: Plan): boolean => currentSpec(plan) === undefined;
