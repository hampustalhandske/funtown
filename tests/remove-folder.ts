import { rmSync } from "node:fs";

/** How long `removeFolder` goes on trying: enough for a process that outlived its killed server in a busy full run. */
const REMOVE_MS = 5_000;

/**
 * Removes the folder `dir` and all in it; nothing to do when it isn't there. A process may still be writing there, and
 * Node's own `maxRetries` lists the folder only once, so a file that lands after the listing makes every retry fail.
 * Here each try removes the folder afresh, every 50 ms for up to about 5 s; then the error is thrown.
 */
export function removeFolder(dir: string): void {
  const end = Date.now() + REMOVE_MS;
  for (;;) {
    try {
      return rmSync(dir, { recursive: true, force: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOTEMPTY" || Date.now() > end) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}
