import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeClaude, leadsOf, listed, listedBg, post, sleep, start, tokenOf, townWhere } from "./helpers.ts";

type Call = [string, string[]];
afterEach(() => vi.restoreAllMocks());

const ev = (name: string, extra: Record<string, unknown> = {}, termProgram: string | null = "Apple_Terminal", tty = "ttys001") => ({
  hook_event_name: name,
  session_id: "s1",
  cwd: "/work/demo-app",
  funtown: { tty, term_program: termProgram, at: 1 },
  ...extra,
});

/** POSTs /jump with the page's token (unless `token` is null) and `origin` (default: the server's own). */
const jump = async (url: string, body: unknown, origin: string | null = url, token: string | null = null) =>
  fetch(`${url}/jump`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(origin ? { origin } : {}),
      "x-funtown-token": token ?? (await tokenOf(url)),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

/**
 * Starts a server whose `run` records its calls (or fails when `fail` is set), with lead s1 present, listed with
 * `pid` (none when undefined) and its process's tty given by `ttyOf` (default: none, as `ps` says for a process
 * with no terminal). `errorLog` is the server's error log path.
 */
async function withLead(
  termProgram: string | null,
  tty = "ttys001",
  o: { fail?: boolean; pid?: number | undefined; ttyOf?: (pid: number) => Promise<string | null>; errorLog?: string } = {},
) {
  const { fail = false, ttyOf = async (): Promise<string | null> => null, errorLog } = o;
  const pid = "pid" in o ? o.pid : 4242; // an explicit undefined means a session listed with no pid
  const calls: Call[] = [];
  // Listed before the server starts, so its first poll sees the lead (the next is 60 s away).
  const fake = fakeClaude();
  fake.list([listed("s1", "/work/demo-app", { pid })]);
  const s = await start({ fake, pollMs: 60_000, errorLog, ttyOf, run: async (f, a) => {
    calls.push([f, a]);
    if (fail) throw new Error("boom");
  } });
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  await post(s.url, ev("SessionStart", {}, termProgram, tty));
  return { ...s, calls };
}

describe("step in the Town state", () => {
  it("step_is_the_last_pretooluse_text_for_lead_and_subagent_and_survives_posttooluse_and_stop", async () => {
    const fake = fakeClaude();
    fake.list([listed("s1", "/work/demo-app")]);
    const { url } = await start({ fake, pollMs: 60_000, run: async () => {} });
    expect(leadsOf(await townWhere(url, (t) => leadsOf(t).length === 1))[0].step).toBeNull();

    await post(url, ev("SubagentStart", { agent_id: "x1", agent_type: "Explore" }));
    await post(url, ev("PreToolUse", { tool_name: "Bash", tool_input: { command: "npm test" } }));
    await post(url, ev("PreToolUse", { agent_id: "x1", agent_type: "Explore", tool_name: "Read", tool_input: { file_path: "/work/demo-app/a.ts" } }));
    await post(url, ev("PostToolUse", { tool_name: "Bash", tool_input: { command: "npm test" } }));
    await post(url, ev("PostToolUse", { agent_id: "x1", agent_type: "Explore", tool_name: "Read" }));
    await post(url, ev("Stop"));

    const town = await townWhere(url, (t) => leadsOf(t)[0].subagents[0]?.step === "Read");
    const lead = leadsOf(town)[0];
    expect(lead.step).toBe("Bash: npm test");
    // the Stop lists no background tasks, so the turn ends though x1 still shows working
    expect(lead).toMatchObject({ stage: "needs_you", needs: "turn ended", activity: null });
    expect(lead.subagents[0].step).toBe("Read");
  });
});

describe("POST /jump command choice", () => {
  it("apple_terminal_runs_osascript_with_the_listed_processs_tty_as_an_argument_never_in_the_script_whatever_the_hooks_tty_says", async () => {
    const asked: number[] = [];
    // The hook's tty is another tab's (the parked 2026-12-10 case), or missing: neither is used.
    for (const hookTty of ["ttys001", ""]) {
      const { url, calls } = await withLead("Apple_Terminal", hookTty, { pid: 4242, ttyOf: async (pid) => (asked.push(pid), "ttys007") });
      expect((await jump(url, { lead: "s1" })).status).toBe(204);
      expect(calls).toHaveLength(1);
      const [file, args] = calls[0];
      expect(file).toBe("osascript");
      expect(args[0]).toBe("-e");
      expect(args[1]).not.toContain("ttys007");
      expect(args[1]).not.toContain("ttys001");
      expect(args.slice(2)).toEqual(["ttys007"]);
    }
    expect(asked).toEqual([4242, 4242]);
  });

  it("apple_terminal_without_a_pid_or_a_valid_process_tty_just_opens_terminal_and_logs_nothing", async () => {
    const logged: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(" ")));
    for (const tty of [null, "", "??", "ttys001; rm -rf /", "/dev/ttys001", "ttys"]) {
      const { url, calls } = await withLead("Apple_Terminal", "ttys001", { ttyOf: async () => tty });
      expect((await jump(url, { lead: "s1" })).status).toBe(204);
      expect(calls).toEqual([["open", ["-a", "Terminal"]]]);
    }
    // No pid listed: nothing is asked of the process table.
    const asked: number[] = [];
    const { url, calls } = await withLead("Apple_Terminal", "ttys001", { pid: undefined, ttyOf: async (pid) => (asked.push(pid), "ttys007") });
    expect((await jump(url, { lead: "s1" })).status).toBe(204);
    expect(calls).toEqual([["open", ["-a", "Terminal"]]]);
    expect(asked).toEqual([]);
    expect(logged.filter((line) => line.includes("jump"))).toEqual([]);
  });

  it("apple_terminal_with_a_pid_that_is_not_a_positive_integer_is_never_looked_up", async () => {
    const asked: unknown[] = [];
    for (const pid of [0, -5, 1.5, "4242; ls"]) {
      const { url, calls } = await withLead("Apple_Terminal", "ttys001", { pid: pid as number, ttyOf: async (p) => (asked.push(p), "ttys007") });
      expect((await jump(url, { lead: "s1" })).status).toBe(204);
      expect(calls).toEqual([["open", ["-a", "Terminal"]]]);
    }
    expect(asked).toEqual([]);
  });

  it("apple_terminal_whose_process_lookup_fails_only_opens_terminal_and_logs_server_jump", async () => {
    const dir = mkdtempSync(join(tmpdir(), "funtown-jump-"));
    try {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const errorLog = join(dir, "errors.log");
      const { url, calls } = await withLead("Apple_Terminal", "ttys001", { errorLog, ttyOf: async () => { throw new Error("ps timed out"); } });
      expect((await jump(url, { lead: "s1" })).status).toBe(204);
      expect(calls).toEqual([["open", ["-a", "Terminal"]]]);
      expect(readFileSync(errorLog, "utf8")).toMatch(/ server jump: .*ps timed out/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the_pid_is_kept_per_listing_and_forgotten_when_a_later_list_gives_none_and_is_not_in_the_state", async () => {
    const asked: number[] = [];
    const fake = fakeClaude();
    fake.list([listed("s1", "/work/demo-app", { pid: 4242 })]);
    const s = await start({ fake, pollMs: 50, run: async () => {}, ttyOf: async (pid) => (asked.push(pid), "ttys007") });
    const town = await townWhere(s.url, (t) => leadsOf(t).length === 1);
    await post(s.url, ev("SessionStart"));
    expect(JSON.stringify(town)).not.toMatch(/"pid"|4242/);
    expect((await jump(s.url, { lead: "s1" })).status).toBe(204);
    expect(asked).toEqual([4242]);
    fake.list([listed("s1", "/work/demo-app", { pid: undefined })]);
    await sleep(300);
    expect((await jump(s.url, { lead: "s1" })).status).toBe(204);
    expect(asked).toEqual([4242]);
  });

  it("apple_terminal_by_default_asks_ps_for_the_listed_processs_tty", async () => {
    // The default lookup, not a fake: this test process's own tty, read the way the hook's test reads it.
    const ps = spawnSync("ps", ["-o", "tty=", "-p", String(process.pid)], { encoding: "utf8" }).stdout.trim();
    const calls: Call[] = [];
    const fake = fakeClaude();
    fake.list([listed("s1", "/work/demo-app", { pid: process.pid })]);
    const { url } = await start({ fake, pollMs: 60_000, run: async (f, a) => void calls.push([f, a]) });
    await townWhere(url, (t) => leadsOf(t).length === 1);
    await post(url, ev("SessionStart"));
    expect((await jump(url, { lead: "s1" })).status).toBe(204);
    expect(calls).toEqual([/^ttys\d+$/.test(ps) ? ["osascript", ["-e", expect.any(String), ps]] : ["open", ["-a", "Terminal"]]]);
  });

  it("a_known_other_terminal_is_opened_by_its_app_name", async () => {
    const { url, calls } = await withLead("ghostty");
    expect((await jump(url, { lead: "s1" })).status).toBe(204);
    expect(calls).toEqual([["open", ["-a", "Ghostty"]]]);
  });
});

describe("terminal in the State agrees with what /jump does", () => {
  type Case = [string, string | null, string | null, { app: string; tab: boolean } | null, Call | null];
  // [name, TERM_PROGRAM, the hook's tty, the State's `terminal`, the command a Jump runs (null: 409)]
  const cases: Case[] = [
    ["apple_terminal_with_a_tty", "Apple_Terminal", "ttys001", { app: "Terminal", tab: true }, ["osascript", ["-e", expect.any(String), "ttys001"]]],
    ["apple_terminal_without_a_tty", "Apple_Terminal", "", { app: "Terminal", tab: false }, ["open", ["-a", "Terminal"]]],
    ["apple_terminal_with_a_tty_not_of_the_form_ttysN", "Apple_Terminal", "/dev/ttys001", { app: "Terminal", tab: false }, ["open", ["-a", "Terminal"]]],
    ["iterm_with_a_tty", "iTerm.app", "ttys001", { app: "iTerm", tab: false }, ["open", ["-a", "iTerm"]]],
    ["iterm_without_a_tty", "iTerm.app", "", { app: "iTerm", tab: false }, ["open", ["-a", "iTerm"]]],
    ["vs_code", "vscode", "ttys001", { app: "VS Code", tab: false }, ["open", ["-a", "Visual Studio Code"]]],
    ["warp", "WarpTerminal", "ttys001", { app: "Warp", tab: false }, ["open", ["-a", "Warp"]]],
    ["ghostty", "ghostty", "ttys001", { app: "Ghostty", tab: false }, ["open", ["-a", "Ghostty"]]],
    ["an_unknown_app", "TestTerm", "ttys001", null, null],
    ["a_missing_term_program", null, "ttys001", null, null],
  ];
  it.each(cases)("%s", async (_name, termProgram, tty, terminal, command) => {
    // The process's tty is what the hook's says when that is a ttysN, as in a session whose hook found the right tab.
    const { url, calls } = await withLead(termProgram, tty ?? "", { ttyOf: async () => (/^ttys\d+$/.test(tty ?? "") ? tty : null) });
    const lead = leadsOf(await townWhere(url, (t) => leadsOf(t)[0]?.termProgram === termProgram || termProgram === null))[0];
    expect(lead.terminal).toEqual(terminal);
    const res = await jump(url, { lead: "s1" });
    if (command === null) {
      expect(res.status).toBe(409);
      expect(calls).toEqual([]);
    } else {
      expect(res.status).toBe(204);
      expect(calls).toEqual([command]);
    }
  });

  it("a_background_lead_has_no_terminal_key_even_with_hook_data", async () => {
    const fake = fakeClaude();
    fake.list([listedBg("b1b1b1b1b1", "/work/demo-app")]);
    const { url } = await start({ fake, pollMs: 60_000 });
    await townWhere(url, (t) => leadsOf(t).length === 1);
    await post(url, { ...ev("SessionStart", {}, "Apple_Terminal", "ttys001"), session_id: "b1b1b1b1b1" });
    const lead = leadsOf(await townWhere(url, (t) => leadsOf(t)[0]?.termProgram === "Apple_Terminal"))[0];
    expect(lead.kind).toBe("background");
    expect("terminal" in lead).toBe(false);
  });
});

describe("POST /jump refusals", () => {
  it("a_missing_or_foreign_origin_gets_403_and_runs_nothing_while_localhost_is_accepted", async () => {
    const { url, calls } = await withLead("ghostty");
    const port = new URL(url).port;
    expect((await jump(url, { lead: "s1" }, null)).status).toBe(403);
    expect((await jump(url, { lead: "s1" }, "http://evil.example")).status).toBe(403);
    expect((await jump(url, { lead: "s1" }, `http://127.0.0.1:${Number(port) + 1}`)).status).toBe(403);
    expect(calls).toEqual([]);
    expect((await jump(url, { lead: "s1" }, `http://localhost:${port}`)).status).toBe(204);
    expect(calls).toHaveLength(1);
  });

  it("a_missing_or_wrong_token_gets_403_even_from_the_servers_own_origin_and_runs_nothing", async () => {
    const { url, calls } = await withLead("ghostty");
    const noToken = await fetch(`${url}/jump`, {
      method: "POST", headers: { "content-type": "application/json", origin: url }, body: JSON.stringify({ lead: "s1" }),
    });
    expect(noToken.status).toBe(403);
    expect((await jump(url, { lead: "s1" }, url, "0".repeat(32))).status).toBe(403);
    expect(calls).toEqual([]);
  });

  it("a_bad_body_gets_400_and_an_unknown_lead_404_and_nothing_runs", async () => {
    const { url, calls } = await withLead("ghostty");
    expect((await jump(url, "{nope")).status).toBe(400);
    expect((await jump(url, { lead: 5 })).status).toBe(400);
    expect((await jump(url, { lead: "nobody" })).status).toBe(404);
    expect(calls).toEqual([]);
  });

  it("a_body_over_64_kb_gets_413_and_runs_nothing", async () => {
    const { url, calls } = await withLead("ghostty");
    expect((await jump(url, { lead: "s1", pad: "x".repeat(70 * 1024) })).status).toBe(413);
    expect(calls).toEqual([]);
  });

  it("an_unknown_or_null_terminal_gets_409_with_the_message_and_runs_nothing", async () => {
    for (const prog of ["TestTerm", null]) {
      const { url, calls } = await withLead(prog);
      const res = await jump(url, { lead: "s1" });
      expect(res.status).toBe(409);
      expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
      expect(await res.text()).toBe("Funtown doesn't know how to open this session's terminal.");
      expect(calls).toEqual([]);
    }
  });

  it("a_failing_command_gets_500_with_the_message_and_the_error_is_logged_to_stderr", async () => {
    const logged: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(" ")));
    const { url } = await withLead("ghostty", "ttys001", { fail: true });
    const res = await jump(url, { lead: "s1" });
    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
    expect(await res.text()).toBe("Couldn't open the terminal.");
    expect(logged.join("\n")).toContain("boom");
  });
});
