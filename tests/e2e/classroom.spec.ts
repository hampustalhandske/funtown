import { expect, test, type Page } from "@playwright/test";
import { STATIONS } from "../../server/types.ts";
import { E2E_URL } from "../fake-claude.ts";
import { fewest, frameCount, watchFrames } from "./frames.ts";
import { Vector3 } from "three";
import { coinAt, faceToWorld } from "../../web/src/town/board-pieces.ts";
import { boardOf } from "../../web/src/town/trail.ts";
import { roomParts } from "../../web/src/town/room.ts";
import { boardView, kingsView } from "../../web/src/town/view.ts";
import { askCard, pr, settledTown, stubStream, visibleWords } from "./stream.ts";

const claude = { version: "2.1.345", problems: [] };
const lead = (id: string, name: string, over: Record<string, unknown> = {}, subagents: unknown[] = []) => ({
  id, name, stage: "working", activity: null, step: null, tty: null, termProgram: null, kind: "terminal", shortId: null, subagents, ...over,
});
const sub = (id: string, name: string, role: string, over: Record<string, unknown> = {}) => ({ id, name, stage: "working", activity: null, step: null, role, ...over });

const DEMO = "/work/demo-app";
/** A cwd whose encoding differs from its text in three ways: a space, a percent sign and a hash. */
const ODD = "/work/a b%41#c";
const STEPS = ["plan", "build", "review", "ship"];
type Phase = { phase: string; note?: string; steps?: string[]; at?: number } | null;

/** The town; `phase` is the demo house's phase file, null for none. */
const state = (phase: Phase = { phase: "build", note: "tests first", steps: STEPS }) => ({
  claude,
  cards: [],
  houses: [
    {
      project: "demo-app",
      cwd: DEMO,
      added: true,
      ...(phase ? { phase: { at: Date.now(), ...phase } } : {}),
      leads: [
        lead("s1", "lead-1", {}, [sub("x1", "Explore-1", "implementer"), sub("x2", "Finished-1", "Plan", { stage: "done" })]),
        lead("s3", "lead-3", { stage: "needs_you", needs: "stuck", reason: "rate limit", since: 9 }),
      ],
      parcels: [
        { number: 4217, title: "Open PR", url: "https://example.test/pull/4217", draft: false, checks: "green", review: { state: "idle" } },
        { number: 4218, title: "Reviewed PR", url: "https://example.test/pull/4218", draft: false, checks: "running", review: { state: "ready", steward: "st1", letter: "L1" } },
      ],
    },
    { project: "other-app", cwd: "/work/other-app", added: true, leads: [lead("s2", "lead-2")] },
    { project: "odd-app", cwd: ODD, added: true, leads: [lead("s4", "lead-4")] },
    { project: "steward", cwd: "/home/me/.funtown/steward", leads: [lead("st1", "steward", { kind: "background", shortId: "st1short" })] },
  ],
});

/** Opens `path` on a stubbed stream; the only requests the page may make are to the server itself. */
async function open(page: Page, path = "/", initial: unknown = state()) {
  const stream = await stubStream(page, initial);
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.goto(path);
  await expect(page.locator("canvas")).toHaveCount(1);
  return stream;
}
const item = (page: Page, name: RegExp | string) => page.getByRole("button", { name });
const building = (page: Page, project: string) => item(page, `${project}, house`);
const hash = (page: Page) => new URL(page.url()).hash;
const inClassroom = (page: Page, cwd = DEMO) => expect.poll(() => hash(page)).toBe(`#in=${encodeURIComponent(cwd)}`);
const inTown = async (page: Page) => {
  await expect(building(page, "demo-app")).toBeAttached();
  await expect.poll(() => hash(page)).toBe("");
};
/** The board's lines in the room's accessible list: its items that are neither buttons nor you. */
const boardLines = async (page: Page) =>
  (await page.getByRole("list", { name: "Town" }).locator("li:not(:has(button))").allInnerTexts()).filter((line) => line !== "you, observer");
const showsBoard = (page: Page) => expect.poll(() => boardLines(page)).toContain("demo-app");

test("a_click_on_a_building_opens_its_classroom_and_sets_the_hash_to_the_encoded_cwd", async ({ page }) => {
  await open(page);
  await building(page, "odd-app").click();
  await inClassroom(page, ODD);
  await expect(item(page, /lead-4/)).toHaveCount(1);
  await expect(item(page, /lead-1/)).toHaveCount(0);
  await expect(building(page, "odd-app")).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveCount(1);
});

test("a_reload_and_a_pasted_link_land_in_the_same_classroom_and_back_from_the_work_view_returns_to_it", async ({ page }) => {
  await open(page, `/#in=${encodeURIComponent(ODD)}`);
  await expect(item(page, /lead-4/)).toHaveCount(1);
  await expect(item(page, /lead-1/)).toHaveCount(0);
  await page.reload();
  await expect(item(page, /lead-4/)).toHaveCount(1);
  expect(hash(page)).toBe(`#in=${encodeURIComponent(ODD)}`);

  await page.getByRole("link", { name: /^work view$/i }).click();
  await expect(page).toHaveURL(new RegExp("/work\\.html#"));
  await page.goBack();
  await expect(page.locator("canvas")).toHaveCount(1);
  await expect(item(page, /lead-4/)).toHaveCount(1);
  expect(hash(page)).toBe(`#in=${encodeURIComponent(ODD)}`);
});

test("a_house_that_does_not_exist_or_stops_existing_falls_back_to_the_town", async ({ page }) => {
  const stream = await open(page, `/#in=${encodeURIComponent("/work/gone")}`);
  await inTown(page);
  await expect(building(page, "other-app")).toBeAttached();
  await building(page, "other-app").click();
  await inClassroom(page, "/work/other-app");
  const next = state() as { houses: { cwd: string }[] };
  next.houses = next.houses.filter((h) => h.cwd !== "/work/other-app");
  stream.send(next);
  await inTown(page);
});

test("escape_closes_an_open_panel_first_then_leaves_the_classroom_and_the_back_icon_leaves_at_once", async ({ page }) => {
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await item(page, /lead-1/).click();
  await expect(page.getByRole("dialog", { name: "lead-1 details" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await inClassroom(page);
  await page.keyboard.press("Escape");
  await inTown(page);

  await building(page, "demo-app").click();
  await inClassroom(page);
  await page.getByRole("button", { name: /back/i }).or(page.getByRole("link", { name: /back/i })).first().click();
  await inTown(page);
  await expect(item(page, /lead-1/)).toHaveCount(1);
});

test("the_work_view_icon_in_the_classroom_goes_to_that_houses_work_view_and_the_towns_icon_stays_plain", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("link", { name: /^work view$/i })).toHaveAttribute("href", "/work.html");
  await building(page, "demo-app").click();
  await inClassroom(page);
  const icon = page.getByRole("link", { name: /^work view$/i });
  await expect(icon).toHaveAttribute("href", `/work.html#${encodeURIComponent(DEMO)}`);
  await icon.click();
  await expect(page).toHaveURL(`${E2E_URL}/work.html#${encodeURIComponent(DEMO)}`);
});

test("the_classroom_holds_this_houses_leads_working_subagents_and_parcels_and_nothing_from_other_houses", async ({ page }) => {
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await expect(item(page, /lead-1/)).toHaveAccessibleName(/demo-app/);
  await expect(item(page, /lead-3/)).toHaveAccessibleName(/stuck/i);
  const hat = item(page, /Explore-1/);
  await expect(hat).toHaveCount(1);
  await expect(hat).toHaveAccessibleName(/implementer/);
  await expect(item(page, /4217/)).toHaveCount(1);
  await expect(item(page, /4218/)).toHaveCount(1);
  await expect(item(page, /Finished-1/)).toHaveCount(0);
  await expect(item(page, /lead-2/)).toHaveCount(0);
  await expect(item(page, /lead-4/)).toHaveCount(0);
});

/** The demo house with lead-1's `workers` and nothing else. */
const withWorkers = (...workers: unknown[]) => {
  const s = state();
  s.houses[0].leads = [lead("s1", "lead-1", {}, workers)];
  return s;
};

test("the_rooms_list_names_each_workers_station_and_says_standing_for_one_past_the_stools", async ({ page }) => {
  // Catches a list that says nothing of where a worker is, or one that hides that a full station's next comer stands.
  await open(page, `/#in=${encodeURIComponent(DEMO)}`, withWorkers(
    sub("w1", "Builder-1", "implementer"), sub("w2", "Tester-1", "test-writer"), sub("w3", "Reader-1", "Explore"),
    sub("w4", "Planner-1", "Plan"), sub("w5", "Checker-1", "ui-reviewer"),
    sub("w6", "Helper-1", "general-purpose"), sub("w7", "Helper-2", "general-purpose"), sub("w8", "Helper-3", "claude"),
  ));
  await expect(item(page, /Builder-1/)).toHaveAccessibleName(/, at the bench$/);
  await expect(item(page, /Tester-1/)).toHaveAccessibleName(/, at the test bench$/);
  await expect(item(page, /Reader-1/)).toHaveAccessibleName(/, at the bookshelf$/);
  await expect(item(page, /Planner-1/)).toHaveAccessibleName(/, at the planning table$/);
  await expect(item(page, /Checker-1/)).toHaveAccessibleName(/, at inspection$/);
  await expect(item(page, /Helper-2/)).toHaveAccessibleName(/, at the bench$/);
  await expect(item(page, /Helper-3/)).toHaveAccessibleName(/, at the bench, standing$/);
});

test("an_implementer_that_edits_a_test_stays_at_the_bench_for_its_20_s_then_moves_to_the_test_bench", async ({ page }) => {
  // Catches a worker that jumps at once on every edit, and one that never moves because nothing draws the room again when its stay is over.
  const start = new Date(2026, 10, 28, 14, 0, 0);
  await page.clock.install({ time: start });
  const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`, withWorkers());
  // The clock stands still from here; the implementer comes in now, so its 20 s count from this moment.
  await page.clock.pauseAt(new Date(start.getTime() + 60_000));
  const builder = (edit: string) => sub("w1", "Builder-1", "implementer", { edit });
  stream.send(withWorkers(builder("code")));
  await expect(item(page, /Builder-1/)).toHaveAccessibleName(/, at the bench$/);
  await page.clock.runFor(5000);
  stream.send(withWorkers(builder("test"), sub("w2", "Helper-1", "claude")));
  await expect(item(page, /Helper-1/), "the edit has arrived").toHaveCount(1);
  await expect(item(page, /Builder-1/)).toHaveAccessibleName(/, at the bench$/);
  // No state comes after this one, so only the room's own timer can move the implementer.
  stream.lose();
  await page.waitForEvent("requestfailed");
  await page.clock.runFor(14_000);
  await expect(item(page, /Builder-1/), "19 s in").toHaveAccessibleName(/, at the bench$/);
  await page.clock.runFor(1500);
  await expect(item(page, /Builder-1/)).toHaveAccessibleName(/, at the test bench$/);
});

test("an_empty_classroom_still_opens_with_a_canvas_and_offers_nothing_to_click_but_its_board_because_the_observer_is_not_a_button", async ({ page }) => {
  const empty = state();
  empty.houses[0].leads = [];
  delete (empty.houses[0] as { parcels?: unknown }).parcels;
  await open(page, `/#in=${encodeURIComponent(DEMO)}`, empty);
  await inClassroom(page);
  await expect(page.getByRole("list", { name: "Town" }).getByRole("button")).toHaveText(["demo-app board"]);
  await expect(page.getByRole("listitem").first()).toBeAttached();
});

test("a_done_subagent_and_an_unlisted_lead_leave_the_classroom_within_5_seconds", async ({ page }) => {
  const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await expect(item(page, /lead-2/), "only this house is in the room").toHaveCount(0);
  await expect(item(page, /Explore-1/)).toHaveCount(1);
  await expect(item(page, /lead-3/)).toHaveCount(1);
  const next = state() as { houses: { leads: { subagents: { stage: string }[] }[] }[] };
  next.houses[0].leads[0].subagents[0].stage = "done";
  next.houses[0].leads.splice(1, 1);
  stream.send(next);
  await expect(item(page, /Explore-1/)).toHaveCount(0, { timeout: 5000 });
  await expect(item(page, /lead-3/)).toHaveCount(0, { timeout: 5000 });
  await expect(item(page, /lead-1/)).toHaveCount(1);
});

test("clicking_a_lead_a_subagent_or_a_parcel_in_the_classroom_opens_the_same_panels_as_the_town", async ({ page }) => {
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await expect(item(page, /lead-2/), "only this house is in the room").toHaveCount(0);
  await item(page, /lead-1/).click();
  await expect(page.getByRole("dialog", { name: "lead-1 details" })).toBeVisible();
  await page.keyboard.press("Escape");
  await item(page, /Explore-1/).click();
  await expect(page.getByRole("dialog", { name: "Explore-1 details" })).toBeVisible();
  await page.keyboard.press("Escape");
  await item(page, /4218/).click();
  await expect(page.getByRole("dialog", { name: "steward details" })).toBeVisible();
  await page.keyboard.press("Escape");
  await item(page, /4217/).click();
  await expect(page.getByRole("dialog", { name: "Pull request 4217" })).toBeVisible();
  await inClassroom(page);
});

test("the_rooms_list_holds_each_steps_name_and_state_then_the_boards_words_for_a_fresh_file_and_follows_a_phase_change", async ({ page }) => {
  const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await expect.poll(() => boardLines(page)).toEqual([
    "plan, done", "build, now", "review, later", "ship, later",
    "demo-app", "build, step 2 of 4", "tests first", "Written just now",
    "No ticket counts in the phase file.",
    "PRs", "#4218 Reviewed PR, checks running", "#4217 Open PR, checks passed", "merged: not read yet",
  ]);

  stream.send(state({ phase: "review", steps: STEPS }));
  await expect.poll(() => boardLines(page), { timeout: 5000 }).toContain("review, step 3 of 4");
  expect(await boardLines(page)).toContain("review, now");
  expect(await boardLines(page)).not.toContain("tests first");
});

test("the_rooms_list_holds_the_old_files_band_and_the_no_file_line", async ({ page }) => {
  const DAY = 86_400_000;
  const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`, state({ phase: "build", steps: STEPS, at: Date.now() - 7 * DAY - 60_000 }));
  await expect.poll(() => boardLines(page)).toContainEqual(expect.stringMatching(/^Not written since .+ \(7 days\)\. It may no longer be true\.$/));

  stream.send(state(null));
  await expect.poll(() => boardLines(page), { timeout: 5000 }).toEqual([
    "demo-app", "No phase file. Funtown shows what one says; any agent or workflow can write .claude/phase.json.",
    "PRs", "#4218 Reviewed PR, checks running", "#4217 Open PR, checks passed", "merged: not read yet",
  ]);
});

test("the_town_view_shows_no_words_before_and_after_a_visit_to_a_classroom", async ({ page }) => {
  await open(page);
  expect(await visibleWords(page)).toEqual([]);
  await building(page, "demo-app").click();
  await inClassroom(page);
  await showsBoard(page);
  expect(await visibleWords(page), "the board's words are in the list only").toEqual([]);
  await page.keyboard.press("Escape");
  await inTown(page);
  await expect.poll(() => visibleWords(page)).toEqual([]);
});

test("the_classroom_fetches_nothing_from_another_origin", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith(E2E_URL) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) outside.push(r.url());
  });
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await showsBoard(page);
  await page.waitForLoadState("networkidle");
  expect(outside).toEqual([]);
});

test("an_asking_lead_and_an_asking_subagent_raise_no_slip_inside_the_room", async ({ page }) => {
  // Catches a raised slip in the room: each adds parts (instances) that the same pair resting, standing and sitting still
  // with nothing in their paws, does not have. The crown on the board is the one sign. The resting lead sits on a stool at its
  // desk, which an asking lead does not: those parts, drawn in the light pass and the shadow pass, are the one difference.
  await watchFrames(page);
  const room = (over: Record<string, unknown>) => {
    const s = state();
    s.houses[0].leads = [lead("s1", "lead-1", over, [sub("x1", "Explore-1", "implementer", over)])];
    return s;
  };
  const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`, room({ stage: "needs_you", needs: "turn ended", since: 5 }));
  await expect(item(page, /Explore-1/)).toHaveCount(1);
  await expect(item(page, /lead-1/)).toHaveAccessibleName(/, finished .*ago/);
  const resting = await fewest(page, "instances");
  stream.send(room({ stage: "needs_you", needs: "waiting", since: 5 }));
  for (const who of [/^lead-1, /, /^Explore-1, /]) await expect(item(page, who)).not.toHaveAccessibleName(/finished/);
  const stool = 2 * (roomParts("#abc", [], [{ x: 0, z: 0 }]).length - roomParts("#abc", [], []).length);
  expect(await fewest(page, "instances")).toBe(resting - stool);
});

test("a_stuck_worker_and_a_stuck_lead_draw_the_stop_sign_in_the_same_two_calls_however_many_are_stuck", async ({ page }) => {
  // Catches a sign that is missing, one drawn as the kit's old stars (a mesh for each), and a sign mesh for each stuck figure.
  // The sign is two instanced meshes (the octagons, and the posts and bars), so the first stuck figure adds two draw calls and the rest none.
  // Only calls are counted: a stuck figure's own parts differ from a working one's (what its paws hold), so its instances do too.
  await watchFrames(page);
  const stuck = { stage: "needs_you", needs: "stuck", reason: "loop", since: 5 };
  const crew = (n: number, over: Record<string, unknown>) => Array.from({ length: n }, (_, i) => sub(`w${i}`, `Builder-${i}`, "implementer", over));
  const room = (workers: unknown[], leadOver: Record<string, unknown> = {}) => {
    const s = state();
    s.houses[0].leads = [lead("s1", "lead-1", leadOver, workers)];
    return s;
  };
  const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`, room(crew(3, {})));
  await expect(item(page, /Builder-2/)).toHaveCount(1);
  await page.waitForTimeout(1500);
  const drawsWorking = await fewest(page);
  stream.send(room(crew(1, stuck).concat(crew(3, {}).slice(1)) as never));
  await expect(item(page, /^Builder-0, /)).toHaveAccessibleName(/stuck/i);
  const drawsOne = await fewest(page);
  expect(drawsOne, "a stuck worker's sign: the octagons and the bars").toBe(drawsWorking + 2);
  // Three stuck workers and a stuck lead: the same two calls.
  stream.send(room(crew(3, stuck), stuck));
  await expect(item(page, /^Builder-2, /)).toHaveAccessibleName(/stuck/i);
  await expect(item(page, /^lead-1, /)).toHaveAccessibleName(/stuck/i);
  expect(await fewest(page), "three workers and the lead stuck").toBe(drawsOne);
});

/** Counts, from the page's start, each upload of a board face's canvas (2048 by 936) to the GPU; gives the count's reader. */
async function watchUploads(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __boardUploads: number };
    w.__boardUploads = 0;
    const P = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    for (const name of ["texImage2D", "texSubImage2D"]) {
      const real = P[name];
      P[name] = function (this: WebGL2RenderingContext, ...a: unknown[]) {
        const source = a[a.length - 1];
        if (source instanceof HTMLCanvasElement && source.width === 2048 && source.height === 936) w.__boardUploads++;
        return real.apply(this, a);
      };
    }
  });
  return () => page.evaluate(() => (window as unknown as { __boardUploads: number }).__boardUploads);
}

test("a_calm_room_paints_its_board_once_and_draws_at_the_slow_pace", async ({ page }) => {
  // Catches a board that is never painted on its canvas, or one repainted (and uploaded) again and again, which would also
  // keep the room from its slow pace.
  test.skip(!!process.env.CI, "the CI runner draws under 30 fps; run locally, like bench:frames");
  await watchFrames(page);
  const uploads = await watchUploads(page);
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await expect.poll(uploads).toBeGreaterThan(0);
  await page.waitForTimeout(2500);
  const [before, painted] = [await frameCount(page), await uploads()];
  await page.waitForTimeout(2000);
  const rate = ((await frameCount(page)) - before) / 2;
  expect(await uploads(), "no upload while nothing changes").toBe(painted);
  expect(rate).toBeGreaterThan(20);
  expect(rate).toBeLessThan(40);
});

test("a_new_age_changes_the_words_but_never_repaints_the_resting_board_which_shows_none", async ({ page }) => {
  // Catches the resting face (and its 10 MB texture) repainted every minute in the file's first hour, for words it never shows.
  const uploads = await watchUploads(page);
  const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await expect.poll(uploads).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  const painted = await uploads();
  stream.send(state({ phase: "build", note: "tests first", steps: STEPS, at: Date.now() - 5 * 60_000 - 5000 }));
  await expect.poll(() => boardLines(page)).toContain("Written 5 min ago");
  await page.waitForTimeout(1000);
  expect(await uploads()).toBe(painted);
});

test("a_pressed_board_still_paints_its_words_when_the_bundled_font_fails_to_load", async ({ page }) => {
  // Catches a press that waits for the font for ever: the words would never be painted, with nothing said.
  await page.addInitScript(() => {
    // Late, as a real failed download is, so the picture's paint and the words' paint reach the GPU in separate frames.
    document.fonts.load = () => new Promise((_, reject) => setTimeout(() => reject(new Error("no font")), 500));
  });
  const uploads = await watchUploads(page);
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await expect.poll(uploads).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  const resting = await uploads();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "demo-app board" })).toHaveAttribute("aria-pressed", "true");
  // One paint for the shrunk picture alone, one more with the words.
  await expect.poll(uploads).toBeGreaterThanOrEqual(resting + 2);
});

/** The demo house with `prs` open PRs and `merged` merged ones, the file fresh; `cards` are held. */
const withBoard = (prs: number, merged: number, cards: unknown[] = []) => {
  const s = state();
  const [demo, ...others] = s.houses;
  const parcels = Array.from({ length: prs }, (_, i) => pr(4300 + i));
  return { ...s, cards, houses: [{ ...demo, parcels, merged }, ...others] };
};

test("the_rooms_draw_calls_are_the_same_with_one_and_with_six_open_prs_and_with_none_and_140_merged", async ({ page }) => {
  // Catches a coin, or a merged PR in the chest, that is a mesh of its own: its draw calls grow with the count.
  await watchFrames(page);
  const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`, withBoard(1, 0));
  await showsBoard(page);
  const one = await fewest(page);
  stream.send(withBoard(6, 0));
  await expect(item(page, /#4305 /)).toHaveCount(1, { timeout: 5000 });
  expect(await fewest(page), "six PRs").toBe(one);
  stream.send(withBoard(6, 140));
  await expect.poll(() => boardLines(page), { timeout: 5000 }).toContain("140 merged");
  expect(await fewest(page), "140 merged").toBe(one);
});

test("a_house_with_a_card_shows_the_crown_on_its_current_stop_and_draws_it", async ({ page }) => {
  // Catches a crown the model puts on the board that is never drawn (the model is checked through boardOf, not pixels).
  await watchFrames(page);
  const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`, withBoard(1, 0));
  await showsBoard(page);
  const calm = await fewest(page, "instances");
  const [house] = (withBoard(1, 0) as unknown as { houses: Parameters<typeof boardOf>[0][] }).houses;
  expect(boardOf(house, false, Date.now()).crown, "nothing waits on you").toBeNull();
  const carded = boardOf(house, true, Date.now());
  const current = carded.stops.find((stop) => stop.state === "now")!;
  expect(carded.crown).toEqual({ on: "stop", x: current.x, y: current.y });
  stream.send(withBoard(1, 0, [askCard("s1", "demo-app")]));
  // Its parts join the board's instanced meshes: it adds instances, not draw calls.
  await expect.poll(() => fewest(page, "instances"), { timeout: 10_000 }).toBeGreaterThan(calm);
});

test.describe("the room's cost", () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  /**
   * The room's budget of draw calls for `yard()` at 1440 by 900, pixel ratio 1: its parts are instanced, one mesh per kind, so a
   * room of any crowd draws about 70, and the clay room with its desks and outlined figures drew 369 for the same house.
   */
  const MAX_ROOM_DRAW_CALLS = 100;
  const ROLES = ["implementer", "test-writer", "Explore", "Plan", "ui-reviewer", "general-purpose"];
  /** The demo house as the ceiling was measured: lead-1 with `workers`, six of mixed types unless given, and two open PRs. */
  const yard = (workers = ROLES.map((role, i) => sub(`w${i}`, `Worker-${i}`, role))) => {
    const s = withWorkers(...workers);
    Object.assign(s.houses[0], { parcels: [pr(4217), pr(4218)] });
    return s;
  };
  /** `n` test-writers spread over the five stations: one type, so they share their part kinds (a kind with no instances draws nothing). */
  const testers = (n: number) => Array.from({ length: n }, (_, i) => sub(`t${i}`, `Tester-${i}`, "test-writer", { station: STATIONS[i % STATIONS.length] }));

  test("the_rooms_draw_calls_are_the_same_with_one_and_with_twelve_workers_and_within_its_budget", async ({ page }) => {
    // Catches a figure, a stool or a station that is a mesh of its own (its draw calls grow with the crowd), and a room that
    // draws more calls than its budget.
    await watchFrames(page);
    const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`, yard());
    await expect(item(page, /Worker-5/)).toHaveCount(1);
    await page.waitForTimeout(1000);
    expect(await fewest(page), "the room's budget").toBeLessThanOrEqual(MAX_ROOM_DRAW_CALLS);
    stream.send(yard(testers(1)));
    await expect(item(page, /Worker-5/)).toHaveCount(0, { timeout: 5000 });
    // Long enough for the five that left to walk to the door and be gone.
    await page.waitForTimeout(9000);
    const one = await fewest(page);
    stream.send(yard(testers(12)));
    await expect(item(page, /Tester-11/)).toHaveCount(1, { timeout: 5000 });
    // Long enough for the newcomers to walk in from the door.
    await page.waitForTimeout(5000);
    expect(await fewest(page), "twelve workers").toBe(one);
  });

  test("the_rooms_draw_calls_are_the_same_with_one_worker_of_each_type_and_with_three_of_each", async ({ page }) => {
    // Catches a part kind that is drawn per figure for some types (a hat, a prop, a station's tool), so a crowd of mixed
    // types, some of them standing, draws more calls than one of each.
    const TYPES: [string, Record<string, unknown>][] = [
      ["implementer", { edit: "code" }], ["implementer", { edit: "test" }], ["test-writer", {}], ["Explore", {}], ["Plan", {}],
      ["ui-reviewer", {}], ["workflow:merger", {}],
    ];
    const each = (n: number) => TYPES.flatMap(([role, over], t) => Array.from({ length: n }, (_, i) => sub(`m${t}-${i}`, `Mixed-${t}-${i}`, role, over)));
    await watchFrames(page);
    const stream = await open(page, `/#in=${encodeURIComponent(DEMO)}`, yard(each(1)));
    await expect(item(page, /Mixed-6-0/)).toHaveCount(1);
    await page.waitForTimeout(1000);
    const one = await fewest(page);
    stream.send(yard(each(3)));
    await expect(item(page, /Mixed-6-2/)).toHaveCount(1, { timeout: 5000 });
    // Long enough for the newcomers to walk in from the door.
    await page.waitForTimeout(6000);
    expect(await fewest(page), "three of each type").toBe(one);
  });
});

test("a_coin_names_its_pr_on_hover_and_a_click_opens_the_pr_pane_and_prs_past_the_sixth_stay_buttons", async ({ page }) => {
  // Catches a coin that takes no pointer, one that opens GitHub, and a seventh PR dropped from the list.
  const t = withBoard(8, 3);
  await open(page, `/#in=${encodeURIComponent(DEMO)}`, t);
  await showsBoard(page);
  await page.waitForTimeout(800);
  for (let n = 4300; n < 4308; n++) await expect(item(page, new RegExp(`#${n} `))).toHaveCount(1);
  const { width, height } = page.viewportSize()!;
  const { camera } = kingsView(width / height);
  const [house] = (t as unknown as { houses: Parameters<typeof boardOf>[0][] }).houses;
  const board = boardOf(house, false, Date.now());
  expect(board.coins, "the first six are drawn").toHaveLength(6);
  const coin = board.coins[0];
  const at = new Vector3(...coinAt(coin)).project(camera);
  const [x, y] = [((at.x + 1) / 2) * width, ((1 - at.y) / 2) * height];
  await page.mouse.move(x, y);
  await expect(page.locator(".plate", { hasText: `#${coin.number} PR ${coin.number}` })).toHaveCount(1);
  await page.mouse.click(x, y);
  await expect(page.getByRole("dialog", { name: `Pull request ${coin.number}` })).toBeVisible();
});

const boardButton = (page: Page) => page.getByRole("button", { name: "demo-app board" });
const pressed = (page: Page, on: boolean) => expect(boardButton(page)).toHaveAttribute("aria-pressed", String(on));
/** A point of the board's face (the trail model's pixels) on the screen, as `view` (the king's place, or the board view once the camera has arrived) sees it. */
function onScreen(page: Page, view: typeof kingsView, p: { x: number; y: number }) {
  const { width, height } = page.viewportSize()!;
  const [x, y, z] = faceToWorld(p);
  const v = new Vector3(x, y, z).project(view(width / height).camera);
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
}
/** The top left of the face: bare board, clear of every piece, the king and the leads. */
const BARE = { x: 150, y: 60 };
/** The camera eases for about 3 s; the board view is reached after it. */
const ARRIVED = 3500;

test("a_click_on_the_board_and_enter_both_press_it_and_the_board_is_a_button_with_aria_pressed", async ({ page }) => {
  // Catches a board that can be pressed only one way, or a pressed state the list never says.
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await showsBoard(page);
  await pressed(page, false);
  const at = onScreen(page, kingsView, BARE);
  await page.waitForTimeout(800); // the camera is at its place after the first frame
  await page.mouse.click(at.x, at.y);
  await pressed(page, true);
  await page.keyboard.press("Escape");
  await pressed(page, false);
  await inClassroom(page);
  await page.keyboard.press("Enter");
  await pressed(page, true);
  await boardButton(page).click();
  await pressed(page, false);
});

test("enter_with_a_pr_pane_open_does_not_press_the_board", async ({ page }) => {
  // Catches an Enter meant for a pane (or a card) that also walks the king up to the board.
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await showsBoard(page);
  await item(page, /4217/).click();
  await expect(page.getByRole("dialog", { name: "Pull request 4217" })).toBeVisible();
  await page.keyboard.press("Enter");
  await pressed(page, false);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await pressed(page, true);
});

test("escape_closes_a_pane_then_the_press_then_the_room_and_a_second_click_on_the_board_closes_the_press", async ({ page }) => {
  // Catches a press that is not its own layer: Esc leaving the room at once, or the press left up after the pane closes.
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await showsBoard(page);
  await page.keyboard.press("Enter");
  await pressed(page, true);
  await item(page, /4217/).click();
  await expect(page.getByRole("dialog", { name: "Pull request 4217" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await pressed(page, true);
  await page.keyboard.press("Escape");
  await pressed(page, false);
  await inClassroom(page);
  await page.keyboard.press("Escape");
  await inTown(page);

  await building(page, "demo-app").click();
  await inClassroom(page);
  await showsBoard(page);
  await page.keyboard.press("Enter");
  await pressed(page, true);
  await page.waitForTimeout(ARRIVED);
  const at = onScreen(page, boardView, BARE);
  await page.mouse.click(at.x, at.y);
  await pressed(page, false);
});

test("leaving_the_room_closes_the_press", async ({ page }) => {
  // Catches a press that is still up when the room is entered again.
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await showsBoard(page);
  await page.keyboard.press("Enter");
  await pressed(page, true);
  await page.getByRole("button", { name: /back to town/i }).click();
  await inTown(page);
  await building(page, "demo-app").click();
  await inClassroom(page);
  await showsBoard(page);
  await pressed(page, false);
});

test("coins_stay_pickable_while_the_board_is_pressed", async ({ page }) => {
  // Catches a coin whose pick target stays where the unshrunk picture had it.
  const t = withBoard(2, 3);
  await open(page, `/#in=${encodeURIComponent(DEMO)}`, t);
  await showsBoard(page);
  await page.keyboard.press("Enter");
  await pressed(page, true);
  await page.waitForTimeout(ARRIVED);
  const [house] = (t as unknown as { houses: Parameters<typeof boardOf>[0][] }).houses;
  const coin = boardOf(house, false, Date.now()).coins[0];
  const { width, height } = page.viewportSize()!;
  const v = new Vector3(...coinAt(coin, true)).project(boardView(width / height).camera);
  await page.mouse.click(((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height);
  await expect(page.getByRole("dialog", { name: `Pull request ${coin.number}` })).toBeVisible();
  await pressed(page, true);
});

test("a_pressed_room_draws_at_the_slow_pace_once_the_walk_and_the_camera_are_done", async ({ page }) => {
  // Catches a press that keeps the room at the fast pace after the walk and the camera are done.
  test.skip(!!process.env.CI, "the CI runner draws under 30 fps; run locally, like bench:frames");
  await watchFrames(page);
  await open(page, `/#in=${encodeURIComponent(DEMO)}`);
  await showsBoard(page);
  await page.keyboard.press("Enter");
  await pressed(page, true);
  await page.waitForTimeout(ARRIVED + 1500);
  const before = await frameCount(page);
  await page.waitForTimeout(2000);
  const rate = ((await frameCount(page)) - before) / 2;
  expect(rate).toBeGreaterThan(20);
  expect(rate).toBeLessThan(40);
});

test("a_project_removed_while_its_classroom_is_open_gives_the_town_back_with_no_page_error", async ({ page }) => {
  // Catches a town whose first frame is drawn before its world is set up, which throws.
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const stream = await open(page);
  await settledTown(page);
  await building(page, "demo-app").click();
  await showsBoard(page);
  await page.keyboard.press("Enter");
  await pressed(page, true);
  await page.waitForTimeout(ARRIVED);
  const full = state();
  stream.send({ ...full, houses: full.houses.filter((h) => h.cwd !== DEMO) });
  await expect(building(page, "other-app")).toBeAttached();
  await expect(building(page, "demo-app")).toHaveCount(0);
  await settledTown(page);
  expect(errors).toEqual([]);
});
