import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { realDir, start, tokenOf } from "./helpers.ts";

/** A server whose recipes file is `file` in a temp folder (not written yet); `get` is GET /recipes with the page token unless `headers` replaces it. */
async function recipesServer() {
  const file = join(realDir(), "recipes.json");
  const s = await start({ recipes: file });
  const token = await tokenOf(s.url);
  const get = (headers: Record<string, string> = { "x-funtown-token": token }) => fetch(`${s.url}/recipes`, { headers });
  const answer = async () => (await (await get()).json()) as { recipes: unknown[]; problem?: string; file?: string };
  const write = (body: unknown) => writeFileSync(file, typeof body === "string" ? body : JSON.stringify(body));
  return { ...s, file, get, answer, write };
}

it("no_recipes_file_gives_an_empty_list_and_no_problem", async () => {
  const s = await recipesServer();
  const res = await s.get();
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("application/json");
  expect(await res.json()).toEqual({ recipes: [], file: s.file });
});

it("the_reply_names_the_file_it_read_whether_it_is_missing_good_or_bad", async () => {
  // Catches a pane footer that names ~/.funtown/recipes.json while FUNTOWN_RECIPES points elsewhere.
  const s = await recipesServer();
  expect((await s.answer()).file).toBe(s.file);
  s.write({ recipes: [{ label: "A", prompt: "a" }] });
  expect((await s.answer()).file).toBe(s.file);
  s.write("recipes: [");
  expect((await s.answer()).file).toBe(s.file);
});

it("a_good_file_gives_its_recipes_in_order_with_where_absent_staying_absent", async () => {
  const s = await recipesServer();
  const full = { label: "Plan", prompt: "Plan {topic}", where: "house", phases: ["plan"], sends: ["planner"] };
  s.write({ recipes: [full, { label: "Build", prompt: "Build it" }] });
  expect(await s.answer()).toEqual({ recipes: [full, { label: "Build", prompt: "Build it" }], file: s.file });
});

it("a_request_without_the_page_token_gets_403", async () => {
  const s = await recipesServer();
  expect((await s.get({})).status).toBe(403);
  expect((await s.get({ "x-funtown-token": "wrong" })).status).toBe(403);
});

it("an_edit_to_the_file_shows_on_the_next_call", async () => {
  const s = await recipesServer();
  s.write({ recipes: [{ label: "One", prompt: "a" }] });
  expect((await s.answer()).recipes).toHaveLength(1);
  s.write({ recipes: [{ label: "One", prompt: "a" }, { label: "Two", prompt: "b" }] });
  expect((await s.answer()).recipes).toHaveLength(2);
});

it("a_file_that_cannot_be_read_as_recipes_gives_no_recipes_and_a_problem_naming_the_file", async () => {
  const s = await recipesServer();
  const bad: [string, unknown, string][] = [
    ["not JSON", "recipes: [", "isn't JSON"],
    ["a list", [], `isn't an object with a "recipes" list`],
    ["no recipes", { other: [] }, `isn't an object with a "recipes" list`],
    ["recipes not a list", { recipes: {} }, `isn't an object with a "recipes" list`],
  ];
  for (const [what, body, reason] of bad) {
    s.write(body);
    const { recipes, problem } = await s.answer();
    expect(recipes, what).toEqual([]);
    expect(problem, what).toContain(s.file);
    expect(problem, what).toContain(reason);
  }
});

it("a_recipes_file_that_is_a_folder_gives_no_recipes_and_a_problem_naming_the_file", async () => {
  const s = await recipesServer();
  mkdirSync(s.file);
  const { recipes, problem } = await s.answer();
  expect(recipes).toEqual([]);
  expect(problem).toContain(`Couldn't read ${s.file}`);
});

it("an_entry_with_a_bad_label_prompt_or_where_is_dropped_whole_and_named_in_the_problem", async () => {
  const s = await recipesServer();
  const good = { label: "Good", prompt: "go" };
  s.write({
    recipes: [
      { label: "No prompt" },
      { label: "", prompt: "x" },
      { label: "   ", prompt: "x" },
      { label: "x".repeat(61), prompt: "x" },
      { label: 5, prompt: "x" },
      { label: "Empty prompt", prompt: "  " },
      { label: "Dash", prompt: "-rf" },
      { label: "Big", prompt: "x".repeat(16 * 1024 + 1) },
      { label: "Where", prompt: "x", where: "elsewhere" },
      { label: "Where null", prompt: "x", where: null },
      "text",
      null,
      good,
    ],
  });
  const { recipes, problem } = await s.answer();
  expect(recipes).toEqual([good]);
  expect(problem).toContain(s.file);
  for (let n = 1; n <= 12; n++) expect(problem, `recipe ${n}`).toContain(`recipe ${n}:`);
  expect(problem).not.toContain("recipe 13:");
});

it("the_edges_of_the_rules_are_kept_a_label_of_60_after_trimming_and_a_prompt_of_16_KB", async () => {
  const s = await recipesServer();
  const label = "x".repeat(60);
  const prompt = "y".repeat(16 * 1024);
  s.write({ recipes: [{ label: `  ${label}  `, prompt, where: "run" }] });
  expect(await s.answer()).toEqual({ recipes: [{ label, prompt, where: "run" }], file: s.file });
});

it("a_bad_phases_or_sends_is_dropped_alone_and_the_entry_kept_and_named_in_the_problem", async () => {
  const s = await recipesServer();
  s.write({
    recipes: [
      { label: "A", prompt: "a", phases: "plan", sends: ["x"] },
      { label: "B", prompt: "b", phases: ["plan"], sends: ["x", 3] },
      { label: "C", prompt: "c", phases: [], sends: [] },
    ],
  });
  const { recipes, problem } = await s.answer();
  expect(recipes).toEqual([
    { label: "A", prompt: "a", sends: ["x"] },
    { label: "B", prompt: "b", phases: ["plan"] },
    { label: "C", prompt: "c", phases: [], sends: [] },
  ]);
  expect(problem).toContain("recipe 1: phases");
  expect(problem).toContain("phases");
  expect(problem).toContain("recipe 2: sends");
  expect(problem).toContain("sends");
});

it("unknown_fields_are_ignored_and_a_clean_file_has_no_problem", async () => {
  const s = await recipesServer();
  s.write({ extra: 1, recipes: [{ label: "A", prompt: "a", colour: "red" }] });
  expect(await s.answer()).toEqual({ recipes: [{ label: "A", prompt: "a" }], file: s.file });
});
