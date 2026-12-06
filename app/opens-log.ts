import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { opensFrom, opensStep, type OpenEvent } from "./opens.ts";

/**
 * Gives the function that tells the opens state machine (started at `start`) one event and appends the lines it gives
 * to `file`, making its folder; `file` null writes nothing. The write is synchronous, so a line written as the app
 * quits still lands; one that fails is logged and the app goes on.
 */
export function opensLog(file: string | null, start: number): (event: OpenEvent) => void {
  let opens = opensFrom(start);
  return (event) => {
    const step = opensStep(opens, event);
    opens = step.state;
    if (!file) return;
    for (const line of step.lines) {
      try {
        mkdirSync(dirname(file), { recursive: true });
        appendFileSync(file, `${JSON.stringify(line)}\n`);
      } catch (error) {
        process.stderr.write(`funtown app: can't write the opens log ${file}: ${error}\n`);
      }
    }
  };
}
