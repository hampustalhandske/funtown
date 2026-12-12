import { resolve } from "node:path";
import { expect, it } from "vitest";
import { connectPage, CWD, fakeClaude, leadsOf, listedBg, postPage, runScript, start, townWhere } from "./helpers.ts";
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
