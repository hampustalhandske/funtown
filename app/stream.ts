import { setTimeout as sleep } from "node:timers/promises";
import type { Town } from "../server/types.ts";
import { LOST_MS } from "../web/src/glance.ts";

/**
 * Reads the server's Town stream (server-sent events) one text chunk at a time: `rest` is what the last call kept,
 * `chunk` the new text. Gives the towns of the whole `state` frames, as the server sent them, the errors of the `state`
 * frames whose data isn't JSON (skipped), and the text of an unfinished frame to pass back with the next chunk.
 * Comments, other fields and other events are skipped.
 */
export function readFrames(rest: string, chunk: string): { states: Town[]; bad: unknown[]; rest: string } {
  const frames = (rest + chunk).split("\n\n");
  const unfinished = frames.pop() ?? "";
  const states: Town[] = [];
  const bad: unknown[] = [];
  for (const frame of frames) {
    let event = "";
    const data: string[] = [];
    for (const line of frame.split("\n")) {
      const colon = line.indexOf(":");
      if (colon === 0) continue; // a comment
      const field = colon === -1 ? line : line.slice(0, colon);
      const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
    }
    if (event !== "state" || data.length === 0) continue;
    try {
      states.push(JSON.parse(data.join("\n")) as Town);
    } catch (error) {
      bad.push(error);
    }
  }
  return { states, bad, rest: unfinished };
}

/** What the app knows of the town: the newest Town (null before the first) and when it lost the server (null while it has it). */
export type Seen = { town: Town | null; lostAt: number | null };

/** How long the app waits before it opens the stream again after an error or an end, in ms. */
const RECONNECT_MS = 2_000;

/**
 * Keeps one connection to `<server>/stream` open until `signal` aborts (in the app, never), opening it again every 2 s
 * after a network error or an end. Gives the `Seen` it keeps up to date, and calls `changed` after each frame and when
 * the server counts as lost: once the stream has been down `LOST_MS`, as on the page. The next frame clears `lostAt`.
 * A frame that doesn't parse is skipped (the first one logged) and a throw from `changed` is logged: neither is the
 * server going away, so neither ends the connection.
 */
export function watchTown(server: string, changed: () => void, signal?: AbortSignal): Seen {
  const seen: Seen = { town: null, lostAt: null };
  let lostTimer: NodeJS.Timeout | undefined;
  let badLogged = false;
  const stopTimer = () => {
    clearTimeout(lostTimer);
    lostTimer = undefined;
  };
  const tell = () => {
    try {
      changed();
    } catch (error) {
      process.stderr.write(`funtown app: showing the town failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
    }
  };
  void (async () => {
    while (!signal?.aborted) {
      try {
        const res = await fetch(`${server}/stream`, { signal });
        if (!res.ok || !res.body) throw new Error(`${server}/stream answered ${res.status}`);
        stopTimer();
        let rest = "";
        for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
          const read = readFrames(rest, chunk);
          rest = read.rest;
          if (read.bad.length > 0 && !badLogged) {
            badLogged = true;
            process.stderr.write(`funtown app: a frame of ${server}/stream doesn't parse and is skipped (logged once): ${read.bad[0]}\n`);
          }
          for (const town of read.states) {
            stopTimer();
            Object.assign(seen, { town, lostAt: null });
            tell();
          }
        }
      } catch {
        // Only the fetch and the body's read throw here: the server is down or went away mid-stream. The timer below
        // counts it, and the loop tries again.
      }
      if (signal?.aborted) break;
      if (lostTimer === undefined && seen.lostAt === null) {
        const downAt = Date.now();
        lostTimer = setTimeout(() => {
          seen.lostAt = downAt;
          tell();
        }, LOST_MS);
      }
      await sleep(RECONNECT_MS, undefined, { signal }).catch(() => {});
    }
    stopTimer();
  })();
  return seen;
}
