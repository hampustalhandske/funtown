import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { errorLines, realDir, refusedUrl, runScript, until } from "./helpers.ts";
import { freePort } from "./ports.ts";

const HOLD = resolve(import.meta.dirname, "../hooks/funtown-hold.ts");
const event = {
  hook_event_name: "PermissionRequest",
  session_id: "abc123",
  cwd: "/work/demo-app",
  tool_name: "Bash",
  tool_input: { command: "npm test" },
};

let server: Server | undefined;
afterEach(() => server?.close());

const input = JSON.stringify(event);

/** A server answering every request with `status` and `body` after `delayMs`; records what it received. */
async function serve(status: number, body: string, delayMs = 0) {
  const got: { method?: string; path?: string; origin?: string; body: string }[] = [];
  server = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      got.push({ method: req.method, path: req.url, origin: req.headers.origin, body: b });
      setTimeout(() => {
        res.statusCode = status;
        res.end(body);
      }, delayMs);
    });
  });
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  return { got, url: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
}

it("hold_hook_prints_the_200_body_verbatim_even_when_the_reply_takes_longer_than_the_event_hooks_deadline", async () => {
  const reply = '{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}';
  const s = await serve(200, reply, 1500);
  const r = await runScript(HOLD, s.url, input);
  expect(r.code).toBe(0);
  expect(r.out).toBe(reply);
  expect(s.got).toHaveLength(1);
  expect(s.got[0]).toMatchObject({ method: "POST", path: "/hold", origin: undefined });
  const { funtown, ...rest } = JSON.parse(s.got[0].body);
  expect(rest).toEqual(event);
  expect(typeof funtown.at).toBe("number");
});

it("hold_hook_prints_nothing_and_exits_0_on_204_and_on_500_and_logs_post_hold_with_the_status_only_for_500", async () => {
  const s204 = await serve(204, "");
  expect(await runScript(HOLD, s204.url, input)).toMatchObject({ code: 0, out: "", lines: [] });
  server!.close();

  const s500 = await serve(500, '{"hookSpecificOutput":"must not be printed"}');
  const r = await runScript(HOLD, s500.url, input);
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.lines).toEqual([expect.objectContaining({ source: "hold", step: "post /hold" })]);
  expect(r.lines[0].message).toContain("500");
});

it("hold_hook_prints_nothing_exits_0_at_once_and_logs_nothing_when_no_server_is_running", async () => {
  const r = await runScript(HOLD, await refusedUrl(), input);
  expect(r).toMatchObject({ code: 0, out: "", lines: [] });
  expect(r.ms).toBeLessThan(2000);
});

/** A server on `port` that destroys the first `drops` requests, then answers `status` and `body`; records each body. */
async function flaky(port: number, drops: number, status: number, body: string) {
  const bodies: string[] = [];
  const srv = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      bodies.push(b);
      if (bodies.length <= drops) return req.socket.destroy();
      res.statusCode = status;
      res.end(body);
    });
  });
  await new Promise<void>((r) => srv.listen(port, "127.0.0.1", r));
  server = srv;
  return { bodies, srv };
}

it("hold_hook_posts_the_same_body_again_every_2_seconds_after_a_reset_until_the_server_replies_and_logs_nothing", async () => {
  // Catches a hook that gives up on a lost connection (the ask is lost with the restart) or re-posts with a new funtown.at.
  const reply = '{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}';
  const port = await freePort();
  const s = await flaky(port, 2, 200, reply);
  const r = await runScript(HOLD, `http://127.0.0.1:${port}`, input);
  expect(r).toMatchObject({ code: 0, out: reply, lines: [] });
  expect(s.bodies).toHaveLength(3);
  expect(new Set(s.bodies).size).toBe(1);
  expect(r.ms).toBeGreaterThanOrEqual(3900);
}, 15_000);

it("hold_hook_exits_at_once_on_a_204_after_a_reset_and_prints_nothing", async () => {
  const port = await freePort();
  const s = await flaky(port, 1, 204, "");
  const r = await runScript(HOLD, `http://127.0.0.1:${port}`, input);
  expect(r).toMatchObject({ code: 0, out: "", lines: [] });
  expect(s.bodies).toHaveLength(2);
}, 15_000);

it("hold_hook_logs_and_exits_on_a_5xx_after_a_reset", async () => {
  const port = await freePort();
  await flaky(port, 1, 500, "no");
  const r = await runScript(HOLD, `http://127.0.0.1:${port}`, input);
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.lines).toEqual([expect.objectContaining({ source: "hold", step: "post /hold" })]);
  expect(r.lines[0].message).toContain("500");
}, 15_000);

it("hold_hook_keeps_trying_while_the_server_refuses_after_having_once_reached_it", async () => {
  // Catches a hook that treats the refusal of a restarting server as "Funtown isn't running" and exits, losing the ask.
  const port = await freePort();
  const first = await flaky(port, 1, 200, "unused");
  const reply = '{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"deny"}}}';
  const hook = runScript(HOLD, `http://127.0.0.1:${port}`, input);
  await until(() => first.bodies.length === 1);
  first.srv.close(); // refuses from here on
  await new Promise((r) => setTimeout(r, 2500)); // past one refused retry
  const second = await flaky(port, 0, 200, reply);
  const r = await hook;
  expect(r).toMatchObject({ code: 0, out: reply, lines: [] });
  expect(second.bodies).toEqual(first.bodies);
}, 15_000);

it.each(["made-up {", "\"made-up\""])("hold_hook_prints_nothing_exits_0_logs_a_fixed_read_event_line_and_posts_nothing_when_stdin_is_%s", async (text) => {
  // Catches input that is not a JSON object stopping the hook (Claude would show no dialog), being posted on, or getting anything but a fixed log line.
  const s = await serve(200, '{"must":"not be printed"}');
  const r = await runScript(HOLD, s.url, text);
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.lines).toEqual([{ source: "hold", step: "read event", message: "Error: input is not a JSON object" }]);
  expect(s.got).toEqual([]);
});

it("hold_hook_prints_a_300_kb_reply_in_full_through_the_pipe", async () => {
  const reply = JSON.stringify({ pad: "x".repeat(300_000) });
  const s = await serve(200, reply);
  const r = await runScript(HOLD, s.url, input);
  expect(r.code).toBe(0);
  expect(r.out.length).toBe(reply.length);
  expect(r.out).toBe(reply);
});

it("hold_hook_logs_print_answer_and_still_exits_0_when_its_stdout_is_closed", async () => {
  const s = await serve(200, JSON.stringify({ pad: "x".repeat(300_000) }));
  const log = join(realDir(), "errors.log");
  const child = spawn(process.execPath, [HOLD], { env: { ...process.env, FUNTOWN_TERMINAL_ONLY: undefined, FUNTOWN_URL: s.url, FUNTOWN_LOG: log } });
  child.stdout.destroy(); // closes the pipe's read end, so printing the answer fails with EPIPE
  child.stdin.end(input);
  const code = await new Promise((r) => child.on("close", r));
  expect(code).toBe(0);
  expect(errorLines(log)).toEqual([expect.objectContaining({ source: "hold", step: "print answer" })]);
});

it.each([
  ["1", true],
  [undefined, undefined],
  ["", undefined],
  ["0", undefined],
  ["true", undefined],
])("hold_hook_posts_funtown_terminal_only_for_the_variable_%j_as_%j", async (value, posted) => {
  const s = await serve(204, "");
  const r = await runScript(HOLD, s.url, input, { FUNTOWN_TERMINAL_ONLY: value });
  expect(r.code).toBe(0);
  const { funtown } = JSON.parse(s.got[0].body);
  expect(typeof funtown.at).toBe("number");
  expect("terminal_only" in funtown).toBe(posted === true);
});
