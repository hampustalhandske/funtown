import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { appendError, defaultErrorLog } from "../server/errors.ts";

/**
 * Installs the hooks of this checkout, then starts the server as `node server/main.ts` does;
 * resolves once it serves, or exits the process with 1 when it can't start. A failed hook
 * install is logged and printed, and never keeps the server down.
 */
export async function installHooksAndServe(): Promise<void> {
  const checkout = join(import.meta.dirname, "..");
  const install = spawnSync(process.execPath, [join(checkout, "hooks", "install.ts"), "install"], {
    cwd: checkout,
    encoding: "utf8",
    timeout: 30_000,
  });
  // A signal that killed the installer (Ctrl+C reaches the whole process group) ends this process too: nothing to log.
  if (install.error || (install.status !== 0 && !install.signal)) {
    // The failure's own line ("SyntaxError: ...") out of the stack the installer prints.
    const named = install.stderr.split("\n").find((l) => /^\w*Error\b/.test(l));
    const why = install.error ?? named ?? `hook install exited with ${install.status ?? install.signal}`;
    appendError(process.env.FUNTOWN_LOG ?? defaultErrorLog(), "server", "hooks", why);
    console.error(`funtown: the hooks were not installed: ${why}`);
  }
  await import("../server/main.ts");
}
