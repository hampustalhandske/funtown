import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { appendError, defaultErrorLog } from "../server/errors.ts";

/**
 * What the Launch Agent runs: puts Funtown's hooks back where this checkout lives, then starts
 * the server exactly as `node server/main.ts` does. A hook install that fails (a `settings.json`
 * that isn't JSON, say) is one `server hooks` line in the error log and never keeps the server
 * down. Works from any folder: every path is this file's own.
 */
const checkout = join(import.meta.dirname, "..");
const install = spawnSync(process.execPath, [join(checkout, "hooks", "install.ts"), "install"], {
  cwd: checkout,
  encoding: "utf8",
  timeout: 30_000,
});
if (install.error || install.status !== 0) {
  // The failure's own line ("SyntaxError: ...") out of the stack the installer prints.
  const named = install.stderr.split("\n").find((l) => /^\w*Error\b/.test(l));
  const why = install.error ?? named ?? `hook install exited with ${install.status ?? install.signal}`;
  appendError(process.env.FUNTOWN_LOG ?? defaultErrorLog(), "server", "hooks", why);
}

await import("../server/main.ts");
