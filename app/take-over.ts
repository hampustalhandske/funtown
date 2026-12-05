import { existsSync, readFileSync } from "node:fs";
import { constants } from "node:os";
import { bootout, bootstrap, isLoaded, missingNodeLine, plistPath, readPlist, waitGoneSync } from "./launch-agent.ts";
import { installHooksAndServe } from "./serve.ts";

/**
 * What `npm start` runs after the page build: installs the hooks and serves from this checkout.
 * With the background server's plist in place it first stops the Launch Agent's job (waiting
 * until it is gone) and hands the job back when this process exits: after Ctrl+C, a kill or a
 * closed terminal, a failed start or a crash. A plist written while this runs is handed back
 * too. A kill -9 can't be caught, so the job then stays stopped until `npm run install-server`
 * runs; the recovery line printed first says so.
 */
const file = plistPath();
/** The plist as it is now; nothing when it is missing, not ours, or can't be read (that one says why). */
const readNow = () => {
  try {
    return existsSync(file) ? readPlist(readFileSync(file, "utf8")) : undefined;
  } catch (err) {
    console.error(`funtown: can't read the background server's plist ${file}: ${(err as Error).message}`);
    return undefined;
  }
};
const first = readNow();

// Whether this run stopped the job, and whether it got as far as serving.
let stopped = false;
let served = false;
// Registered before the stop, so a stop that throws still hands back what it may have stopped.
process.on("exit", () => {
  const plist = readNow();
  // Not this run's job to start when it neither stopped it nor served.
  if (!plist || !(stopped || served)) return;
  if (!existsSync(plist.node)) {
    console.log(missingNodeLine(plist.node, plist.checkout));
    return;
  }
  try {
    // A signal during the stop leaves the job still exiting, and launchd refuses a start until it is gone.
    if (stopped && isLoaded()) {
      console.log("waiting for the background server to stop before it starts again...");
      if (!waitGoneSync()) throw new Error(`the background server didn't stop, so it wasn't started again; run npm run install-server in ${plist.checkout}`);
    }
    bootstrap(file);
  } catch (err) {
    console.error((err as Error).message);
  }
});

// Until the server has its own handlers, a signal would end the process without its `exit` event.
const leave = (["SIGINT", "SIGTERM", "SIGHUP"] as const).map((signal) => [signal, () => process.exit(128 + constants.signals[signal])] as const);
for (const [signal, handler] of leave) process.on(signal, handler);

if (first) {
  console.log(`the background server is stopped while this runs; if this is killed hard, run npm run install-server in ${first.checkout}`);
  stopped = isLoaded();
  if (stopped) await bootout();
}
await installHooksAndServe();
// The server has its own handlers by now, and a signal can't land between the two.
for (const [signal, handler] of leave) process.off(signal, handler);
served = true;
