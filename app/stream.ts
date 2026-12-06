import { setTimeout as sleep } from "node:timers/promises";
import type { Town } from "../server/types.ts";
import { LOST_MS } from "../web/src/glance.ts";

/**
 * Reads the server's Town stream (server-sent events) one text chunk at a time: `rest` is what the last call kept,
 * `chunk` the new text. Gives the towns of the whole `state` frames, as the server sent them, and the text of an
 * unfinished frame to pass back with the next chunk. Comments, other fields and other events are skipped.
 */
export function readFrames(rest: string, chunk: string): { states: Town[]; rest: string } {
  const frames = (rest + chunk).split("\n\n");
  const unfinished = frames.pop() ?? "";
  const states: Town[] = [];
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
    if (event === "state" && data.length > 0) states.push(JSON.parse(data.join("\n")) as Town);
  }
  return { states, rest: unfinished };
}

/** What the app knows of the town: the newest Town (null before the first) and when it lost the server (null while it has it). */
export type Seen = { town: Town | null; lostAt: number | null };

/** How long the app waits before it opens the stream again after an error or an end, in ms. */
const RECONNECT_MS = 2_000;

/**
 * Keeps one connection to `<server>/stream` open for as long as the app runs, opening it again every 2 s after an
 * error or an end. Gives the `Seen` it keeps up to date, and calls `changed` after each frame and when the server
 * counts as lost: once the stream has been down `LOST_MS`, as on the page. The next frame clears `lostAt`.
 */
export function watchTown(server: string, changed: () => void): Seen {
  const seen: Seen = { town: null, lostAt: null };
  let lostTimer: NodeJS.Timeout | undefined;
  const stopTimer = () => {
    clearTimeout(lostTimer);
    lostTimer = undefined;
  };
  void (async () => {
    for (;;) {
      try {
        const res = await fetch(`${server}/stream`);
        if (!res.ok || !res.body) throw new Error(`${server}/stream answered ${res.status}`);
        stopTimer();
        let rest = "";
        for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
          const read = readFrames(rest, chunk);
          rest = read.rest;
          for (const town of read.states) {
            stopTimer();
            Object.assign(seen, { town, lostAt: null });
            changed();
          }
        }
      } catch {
        // The server is down or went away mid-stream: the timer below counts it, and the loop tries again.
      }
      if (lostTimer === undefined && seen.lostAt === null) {
        const downAt = Date.now();
        lostTimer = setTimeout(() => {
          seen.lostAt = downAt;
          changed();
        }, LOST_MS);
      }
      await sleep(RECONNECT_MS);
    }
  })();
  return seen;
}
