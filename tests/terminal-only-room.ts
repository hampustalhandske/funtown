import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import { CWD, fakeClaude, jsonLines, leadsOf, listed, listedBg, postPage, realDir, start, townWhere, type Json } from "./helpers.ts";
import type { Town } from "../server/types.ts";

/** What the terminal-only tests share: the sessions their server lists, a question, and the server with its marks file. */

export const T1 = listed("s1", CWD);
export const T2 = listed("s2", CWD);
/** A background lead, which is never terminal-only. */
export const LEAD = listedBg("bg111111-0000-4000-8000-000000000000", CWD, { status: "busy" });

export type Ask = { tool_name: string; tool_input: Json };
/** A low question, as its hook payload names it. */
export const question: Ask = {
  tool_name: "AskUserQuestion",
  tool_input: { questions: [{ question: "Which db?", header: "low: db", multiSelect: false, options: [{ label: "Postgres", description: "" }, { label: "SQLite", description: "" }] }] },
};

type Marks = { sessions: Record<string, number>; off: Record<string, number> };

/** The ids of the leads `t` says are terminal-only. */
export const markedIn = (t: Town) => leadsOf(t).filter((l) => l.terminalOnly).map((l) => l.id);

/**
 * A server polling every 100 ms that lists `listing`, with a fresh answers log (`lines`) and a marks file in a temp folder
 * that holds `file` at the start (`sessions` marked, `off` turned off; not there at all by default). `open` starts another
 * server on the same files and list. `raw` posts the route as the page does unless `headers` replaces them, `mark` gives its
 * status and `turn` expects the 204; `marked` is the ids the next State that satisfies `ok` says are terminal-only.
 */
export async function room({ file, listing = [T1, T2, LEAD], fake = fakeClaude(), ...opts }: Parameters<typeof start>[0] & { file?: Partial<Marks>; listing?: ReturnType<typeof listed>[] } = {}) {
  const dir = realDir();
  const log = join(dir, "answers.jsonl");
  const options = { fake, answerLog: log, terminalOnlyMarks: join(dir, "marks.json"), ...opts };
  const path = options.terminalOnlyMarks;
  if (file && path) writeFileSync(path, JSON.stringify({ sessions: {}, off: {}, ...file }));
  fake.list(listing);
  const open = async () => {
    const s = await start(options);
    await townWhere(s.url, (t) => t.listedAt !== undefined && leadsOf(t).length === listing.length);
    return s;
  };
  const s = await open();
  const raw = (body: unknown, headers?: Record<string, string>) => postPage(s, "/sessions/terminal-only", body, headers);
  const mark = async (session: string, on: boolean) => (await raw({ session, on })).status;
  return {
    ...s, open, path, raw, mark,
    turn: async (on: boolean, session = "s1") => expect(await mark(session, on)).toBe(204),
    marked: async (ok: (ids: string[]) => boolean = () => true) => markedIn(await townWhere(s.url, (t) => ok(markedIn(t)))),
    file: () => JSON.parse(readFileSync(path!, "utf8")) as Marks,
    lines: () => jsonLines(log),
  };
}
