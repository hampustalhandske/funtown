import { existsSync, readFileSync } from "node:fs";
import { bootout, bootstrap, isLoaded, missingNodeLine, plistPath, readPlist } from "./launch-agent.ts";
import { installHooksAndServe } from "./serve.ts";

/**
 * What `npm start` runs after the page build. With the background server installed it stops the
 * Launch Agent's job (waiting until it is gone), serves from this checkout, and hands the job
 * back when this process exits: after Ctrl+C, a kill or a closed terminal (the server turns
 * those into a clean exit), a failed start or a crash. A kill -9 can't be caught, so the job
 * then stays stopped until `npm run install-server` runs. Without one, it only installs the
 * hooks and serves.
 */
const file = plistPath();
const plist = existsSync(file) ? readPlist(readFileSync(file, "utf8")) : undefined;

if (plist) {
  // Whether this run stopped the job, and whether it got as far as serving.
  const stopped = isLoaded();
  let served = false;
  // Set before the stop, so a stop that throws still hands back what it may have stopped.
  process.on("exit", () => {
    // Not this run's job to start when it neither stopped it nor served.
    if (!existsSync(file) || !(stopped || served)) return;
    if (!existsSync(plist.node)) {
      console.log(missingNodeLine(plist.node, plist.checkout));
      return;
    }
    try {
      bootstrap(file);
    } catch (err) {
      console.error((err as Error).message);
    }
  });
  if (stopped) {
    await bootout();
    console.log(`Stopped the background server while this runs. If this is killed hard, run npm run install-server in ${plist.checkout} to bring it back.`);
  }
  await installHooksAndServe();
  served = true;
} else {
  await installHooksAndServe();
}
