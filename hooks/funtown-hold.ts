// The hold hook, installed on PermissionRequest only: Claude Code runs it while a session's own dialog shows (a
// permission, a question or a plan), and it waits here until the card is answered in Funtown, which closes the dialog.
// It prints nothing, and so lets the dialog stand, whenever Funtown has no answer.
//
// Once its request has reached the server, a reset or a close with no reply (the server restarting) is not an
// answer: it posts the same body (the same `funtown.at`) again every 2 s, also while the connection is refused,
// until the server replies or Claude ends it (its timeout, Esc, the session's end). A first request that is
// refused exits at once, so a Mac where Funtown isn't running collects no waiting hooks.
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { appendError, defaultErrorLog, isRefused } from "../server/errors.ts";
import { parseObject } from "../server/json.ts";

const url = process.env.FUNTOWN_URL ?? "http://127.0.0.1:4777";
const logPath = process.env.FUNTOWN_LOG ?? defaultErrorLog();

/** How long to wait before posting again after the connection was lost. */
const RETRY_MS = 2000;

const log = (step: string, err: unknown) => appendError(logPath, "hold", step, err);

/** True when `err` is a connection lost mid-request: the server ended without a reply. */
const isLost = (err: unknown) => (err as { code?: string } | null)?.code === "ECONNRESET";

/** POSTs `body` to the server's /hold and resolves with the status and body once it replies, however long that takes. */
function post(body: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      `${url}/hold`,
      { method: "POST", headers: { "content-type": "application/json" } },
      (res) => {
        res.setEncoding("utf8");
        let text = "";
        res.on("data", (chunk: string) => (text += chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

// Claude shows its own dialog whenever this prints nothing, so every failure logs and exits 0.
let step = "read event";
try {
  const event = parseObject(readFileSync(0, "utf8"));
  // The event hook can lose its post, so the variable travels with the hold too.
  event.funtown = { at: Date.now(), ...(process.env.FUNTOWN_TERMINAL_ONLY === "1" ? { terminal_only: true } : {}) };
  step = "post /hold";
  const body = JSON.stringify(event);
  let reached = false;
  let reply: { status: number; text: string } | undefined;
  while (!reply) {
    try {
      reply = await post(body);
    } catch (err) {
      // Refused before the server was ever reached: Funtown isn't running, so the dialog stands alone.
      if (isRefused(err) && !reached) throw err;
      // Refused after a reach is a restart under way, and a lost connection is one starting; anything else is a failure.
      if (!isRefused(err) && !isLost(err)) throw err;
      reached = true;
      await new Promise((r) => setTimeout(r, RETRY_MS));
    }
  }
  const { status, text } = reply;
  // stdout to a pipe is async, so wait for the write or an exit cuts the output at 64 KB.
  if (status === 200) {
    step = "print answer";
    await new Promise<void>((done, fail) => {
      process.stdout.once("error", fail);
      process.stdout.write(text, (err) => (err ? fail(err) : done()));
    });
  } else if (status !== 204) log("post /hold", `returned ${status}`);
} catch (err) {
  if (!(step === "post /hold" && isRefused(err))) log(step, err);
}
process.exit(0);
