#!/usr/bin/env node
// A stand-in for the `claude` executable. State lives in files next to this script:
//   list.json (the `agents --json` output, written raw), version, and the switches
//   list-fail, version-fail, bg-fail (what it prints on stderr); list-delay (ms `agents --json` waits before printing
//   what list.json held when it was asked) and list-asks (one character per `agents --json`
//   call; its pid goes to agents.pids); list-queue.json (lists `agents --json` prints one per call before list.json, a null
//   one failing as list-fail does; the last, a list, then becomes list.json). `--bg` appends (cwd, argv, CLAUDE*/AI_AGENT variable names) to started.json and lists a new background session (none
//   with bg-unlisted); `--resume <id> --bg ...` does the same as `--bg` but keeps the id: it prints `backgrounded · <first 8 of id>`
//   and lists a background row with that sessionId, named after its last argument, or with resume-copy (a stderr text where
//   {old} and {new} are the two short ids) starts a copy under a new id and prints that text on stderr; with bg-first, either
//   prints that file's text on stdout before its id, and with bg-delay (ms) waits that long after listing before it prints (its pid goes to bg.pids; with bg-ignores-term it ignores SIGTERM, and with bg-lingers it prints first and then waits); `attach <id>` prints its TERM, COLORTERM, TERM_PROGRAM and the names of the terminal-program variables it got, echoes every input chunk as `got:<JSON string>` and appends it to attach-<id>.input, records the environment it saw in attach-<id>.env, and
//   with attach-chatty also prints a dot every 100 ms, so its output never pauses, and with
//   attach-sticky outlives a hangup by a second, with attach-prompt draws `PROMPT-BOX` on the screen's last row (again after each resize), as Claude draws its prompt box there, and with attach-modes turns on bracketed paste and mouse mode (button tracking, SGR encoding) the way Claude does, and with attach-silent prints nothing of its own (no first line, no size lines, so a client that hasn't woken yet) until it is typed to, when it echoes `got:` like any attach, and with attach-links prints three links after its first line, each
//   alone on a line from column 0: a plain http URL, an OSC 8 https link and an OSC 8 javascript: link. `stop <id>` appends its argv to stop-calls.jsonl and removes the
//   listed session whose short id is <id> (exit 1 with a message when none is listed, or always with stop-fail).
//   With attach-exit (its first line the exit code, the rest a line to print) `attach` prints that line after its first and exits with that code.
// It also stands in for `gh`: `pr list --state merged ...` appends (cwd, argv) to merged-calls.jsonl, apart from the open-list calls, and prints
//   merged.json's list for its cwd (`[]` when none is set; a null entry or `{ fail: text }` fails as below), after merged-delay ms when that file is set (its pid goes to merged.pids; with merged-ignores-term it ignores SIGTERM). Any other `pr list ...` appends (cwd, argv) to pr-calls.jsonl and prints
//   prs.json's list for its cwd, each PR as given, `statusCheckRollup` included (`[]` when none is set; a null entry fails with a network error, `{ fail: text }` fails with `text` on stderr, both exit 1).
const fs = process.getBuiltinModule("fs");
const path = process.getBuiltinModule("path");
const crypto = process.getBuiltinModule("crypto");

const dir = __dirname;
const file = (n) => path.join(dir, n);
const read = (n, d) => (fs.existsSync(file(n)) ? fs.readFileSync(file(n), "utf8") : d);
const argv = process.argv.slice(2);
const out = (s) => process.stdout.write(s);

if (argv[0] === "--version") {
  if (fs.existsSync(file("version-fail"))) process.exit(1);
  out(`${read("version", "2.1.345").trim()} (Claude Code)\n`);
} else if (argv[0] === "agents" && argv[1] === "--json") {
  if (fs.existsSync(file("list-fail"))) {
    process.stderr.write("agents failed\n");
    process.exit(1);
  }
  fs.appendFileSync(file("list-asks"), "x");
  fs.appendFileSync(file("agents.pids"), `${process.pid}\n`);
  const queue = JSON.parse(read("list-queue.json", "null"));
  let text = read("list.json", "[]");
  if (queue) {
    const [first, ...rest] = queue;
    const [name, value] = rest.length ? ["list-queue", rest] : ["list", first];
    fs.writeFileSync(file(`${name}.tmp`), JSON.stringify(value));
    fs.renameSync(file(`${name}.tmp`), file(`${name}.json`));
    if (!rest.length) fs.rmSync(file("list-queue.json"));
    if (first === null) {
      process.stderr.write("agents failed\n");
      process.exit(1);
    }
    text = JSON.stringify(first);
  }
  const delay = Number(read("list-delay", "0"));
  if (delay > 0) setTimeout(() => out(text), delay);
  else out(text);
} else if (argv[0] === "--bg" || (argv[0] === "--resume" && argv[2] === "--bg")) {
  if (fs.existsSync(file("bg-fail"))) {
    process.stderr.write(read("bg-fail", ""));
    process.exit(1);
  }
  const resumed = argv[0] === "--resume" ? argv[1] : null;
  const copy = resumed !== null && fs.existsSync(file("resume-copy"));
  const id = resumed !== null && !copy ? resumed.slice(0, 8) : crypto.randomBytes(4).toString("hex");
  const started = JSON.parse(read("started.json", "[]"));
  const leaked = Object.keys(process.env).filter((k) => /^(CLAUDE|AI_AGENT)/.test(k));
  started.push({ cwd: process.cwd(), argv, env: leaked, termProgram: process.env.TERM_PROGRAM });
  // Through a rename, as the list: a test that polls it never reads half a file.
  fs.writeFileSync(file("started.tmp"), JSON.stringify(started));
  fs.renameSync(file("started.tmp"), file("started.json"));
  if (!fs.existsSync(file("bg-unlisted"))) {
    const list = JSON.parse(read("list.json", "[]"));
    list.push({
      sessionId: resumed !== null && !copy ? resumed : `${id}-0000-4000-8000-000000000000`, id,
      name: resumed !== null ? argv[argv.length - 1] : `fresh-${id}`, kind: "background",
      pid: process.pid, cwd: process.cwd(), startedAt: Date.now(), status: "idle",
    });
    fs.writeFileSync(file("list.tmp"), JSON.stringify(list));
    fs.renameSync(file("list.tmp"), file("list.json"));
  }
  if (copy) process.stderr.write(read("resume-copy", "").replaceAll("{old}", resumed.slice(0, 8)).replaceAll("{new}", id));
  const print = () => out(read("bg-first", "") + (resumed !== null ? `backgrounded \u00b7 ${id}\n` : `${id}\n`));
  const delay = Number(read("bg-delay", "0"));
  if (fs.existsSync(file("bg-ignores-term"))) process.on("SIGTERM", () => {});
  fs.appendFileSync(file("bg.pids"), `${process.pid}\n`);
  const lingers = fs.existsSync(file("bg-lingers"));
  if (lingers) print();
  if (delay > 0) setTimeout(lingers ? () => {} : print, delay);
  else if (!lingers) print();
} else if (argv[0] === "stop") {
  fs.appendFileSync(file("stop-calls.jsonl"), JSON.stringify(argv) + "\n");
  const list = JSON.parse(read("list.json", "[]"));
  const rest = list.filter((s) => s.id !== argv[1]);
  if (fs.existsSync(file("stop-fail")) || rest.length === list.length || argv.length !== 2) {
    process.stderr.write("stop failed\n");
    process.exit(1);
  }
  fs.writeFileSync(file("list.tmp"), JSON.stringify(rest));
  fs.renameSync(file("list.tmp"), file("list.json"));
} else if (argv[0] === "pr" && argv[1] === "list") {
  const merged = argv[argv.indexOf("--state") + 1] === "merged";
  fs.appendFileSync(file(merged ? "merged-calls.jsonl" : "pr-calls.jsonl"), JSON.stringify({ cwd: process.cwd(), argv }) + "\n");
  const prs = JSON.parse(read(merged ? "merged.json" : "prs.json", "{}"))[process.cwd()];
  const answer = () => {
    if (prs === null || (prs && prs.fail !== undefined)) {
      process.stderr.write((prs === null ? "error connecting to api.github.com" : prs.fail) + "\n");
      process.exit(1);
    }
    out(JSON.stringify(prs ?? []));
  };
  const delay = merged ? Number(read("merged-delay", "0")) : 0;
  if (merged && fs.existsSync(file("merged-ignores-term"))) process.on("SIGTERM", () => {});
  if (merged) fs.appendFileSync(file("merged.pids"), `${process.pid}\n`);
  if (delay > 0) setTimeout(answer, delay);
  else answer();
} else if (argv[0] === "attach") {
  const id = argv[1];
  process.stdin.setRawMode(true);
  fs.appendFileSync(file(`attach-${id}.pids`), `${process.pid}\n`);
  const leaked = Object.keys(process.env).filter((k) => /^(CLAUDE|AI_AGENT)/.test(k));
  const size = () => `${process.stdout.columns}x${process.stdout.rows}`;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- a plain script: the fake installs terminal-vars.cjs beside itself
  const termVars = require("./terminal-vars.cjs")();
  fs.appendFileSync(file(`attach-${id}.env`), JSON.stringify({ claude: leaked.sort(), term: process.env.TERM, colorterm: process.env.COLORTERM, termProgram: process.env.TERM_PROGRAM ?? null, termVars }) + "\n");
  const silent = fs.existsSync(file("attach-silent"));
  if (!silent) out(`attached ${id} TERM=${process.env.TERM} size:${size()} env:[${leaked.sort().join(",")}] COLORTERM=${process.env.COLORTERM} TERM_PROGRAM=${process.env.TERM_PROGRAM} terminal-vars:[${termVars.join(",")}]\r\n`);
  if (fs.existsSync(file("attach-exit"))) {
    const [code, ...line] = read("attach-exit", "0").split("\n");
    out(line.join("\n") + "\r\n");
    setTimeout(() => process.exit(Number(code)), 50);
  }
  if (fs.existsSync(file("attach-links"))) {
    const osc = (url, text) => `\x1b]8;;${url}\x1b\\${text}\x1b]8;;\x1b\\\r\n`;
    out("http://example.test/plain\r\n" + osc("https://example.test/osc", "osc-link") + osc("javascript:alert(1)", "js-link"));
  }
  if (fs.existsSync(file("attach-modes"))) out("\x1b[?2004h\x1b[?1000h\x1b[?1006h");
  const prompt = () => fs.existsSync(file("attach-prompt")) && out(`\x1b7\x1b[${process.stdout.rows};1HPROMPT-BOX\x1b8`);
  if (!silent) prompt();
  process.stdout.on("resize", () => {
    if (silent) return;
    out(`size:${size()}\r\n`);
    prompt();
  });
  if (fs.existsSync(file("attach-chatty"))) setInterval(() => out("."), 100);
  if (fs.existsSync(file("attach-sticky"))) process.on("SIGHUP", () => setTimeout(() => process.exit(0), 1000));
  process.stdin.on("data", (d) => {
    fs.appendFileSync(file(`attach-${id}.input`), d);
    const s = d.toString();
    if (s === "quit") process.exit(0);
    out(`got:${JSON.stringify(s)}\r\n`);
  });
} else {
  process.stderr.write(`fake claude: unexpected arguments ${JSON.stringify(argv)}\n`);
  process.exit(2);
}
