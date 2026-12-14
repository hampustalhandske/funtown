import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { cardsWhere, connectPage, CWD, fakeClaude, frames, jsonLines, leadsOf, listed, listedBg, postPage, realDir, runScript, sleep, start, townWhere } from "./helpers.ts";
import { freePort } from "./ports.ts";

const HOLD = resolve(import.meta.dirname, "../hooks/funtown-hold.ts");
const BG = "bg111111-0000-4000-8000-000000000000";
const permission = JSON.stringify({
  hook_event_name: "PermissionRequest",
  session_id: BG,
  cwd: CWD,
  tool_name: "Bash",
  tool_input: { command: "rm -rf build" },
});

it("a_card_held_by_the_real_hook_comes_back_after_the_server_restarts_with_its_first_at_and_its_answer_reaches_the_hook", async () => {
  // Catches a restart that drops an open ask (a 204 at close, a hook that exits, or a card with a new `at`).
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const fake = fakeClaude().list([listedBg(BG, CWD, { status: "busy" })]);
  const boot = async () => {
    const s = await start({ port, fake, pollMs: 60_000 });
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    connectPage(s.url);
    return s;
  };

  const before = await boot();
  const hook = runScript(HOLD, url, permission);
  const [card] = (await townWhere(url, (t) => t.cards.length === 1, 8000)).cards;
  await before.close();

  const after = await boot();
  const [back] = (await townWhere(url, (t) => t.cards.length === 1, 8000)).cards;
  expect(back.at).toBe(card.at);
  expect(back.id).not.toBe(card.id);

  expect((await postPage(after, "/answer", { card: back.id, decision: "allow" })).status).toBe(204);
  const r = await hook;
  expect(r).toMatchObject({ code: 0, lines: [] });
  expect(JSON.parse(r.out)).toEqual({ hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } });
}, 30_000);

it("a_marked_sessions_ask_held_by_the_real_hook_over_a_restart_is_let_go_at_the_listing_with_one_line_and_no_card", async () => {
  // Breaks if the re-posted hold is carded before the mark from the file is applied, or the hook is left waiting.
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const dir = realDir();
  const paths = { answerLog: join(dir, "answers.jsonl"), terminalOnlyMarks: join(dir, "marks.json") };
  const fake = fakeClaude().list([listed("s1", CWD)]);
  const before = await start({ port, fake, ...paths });
  const hook = runScript(HOLD, url, JSON.stringify({ ...JSON.parse(permission), session_id: "s1" }));
  const [card] = await cardsWhere(url, (c) => c.length === 1);
  await before.close();

  writeFileSync(paths.terminalOnlyMarks, JSON.stringify({ sessions: { s1: Date.now() }, off: {} }));
  fake.list([]);
  // Long enough that the hold is still waiting when the session is listed, 3 s in: the hook posts again every 2 s.
  await start({ port, fake, unlistedMs: 20_000, ...paths });
  const seen = frames({ url });
  await sleep(3000);
  expect(jsonLines(paths.answerLog)).toEqual([]);
  fake.list([listed("s1", CWD)]);
  expect(await hook).toMatchObject({ code: 0, out: "", lines: [] });
  expect(jsonLines(paths.answerLog)).toEqual([expect.objectContaining({ lead: "s1", asked: card.at, by: "unshown", reason: "terminal-only" })]);
  await townWhere(url, (t) => leadsOf(t).length === 1);
  expect(seen.filter((t) => t.cards.length)).toEqual([]);
}, 30_000);
