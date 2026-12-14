import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { iconStateOf } from "../app/loud.ts";
import { readFrames, watchTown } from "../app/stream.ts";
import { until } from "./helpers.ts";
import { house, lead, needs, parcel, town } from "./town/fixtures.ts";

/** Feeds `chunks` to the parser one after another; gives every state it read, in order, and what it kept for later. */
function feed(chunks: string[]) {
  let rest = "";
  const states: unknown[] = [];
  for (const chunk of chunks) {
    const read = readFrames(rest, chunk);
    states.push(...read.states);
    rest = read.rest;
  }
  return { states, rest };
}

describe("readFrames", () => {
  test("a_whole_state_frame_gives_its_town", () => {
    expect(feed(['event: state\ndata: {"n":1}\n\n']).states).toEqual([{ n: 1 }]);
  });

  test("two_frames_in_one_chunk_give_both_in_order", () => {
    expect(feed(['event: state\ndata: {"n":1}\n\nevent: state\ndata: {"n":2}\n\n']).states).toEqual([{ n: 1 }, { n: 2 }]);
  });

  test("a_frame_split_across_chunks_waits_for_its_end", () => {
    const first = feed(['event: state\ndata: {"n"']);
    expect(first.states).toEqual([]);
    expect(feed(['event: sta', 'te\ndata: {"n"', ':1}\n', '\n']).states).toEqual([{ n: 1 }]);
  });

  test("a_comment_line_and_a_retry_line_are_skipped", () => {
    expect(feed([': keep-alive\n\nretry: 50\nevent: state\n: note\ndata: {"n":1}\n\n']).states).toEqual([{ n: 1 }]);
  });

  test("an_event_other_than_state_and_a_frame_without_an_event_are_ignored", () => {
    expect(feed(['event: ping\ndata: {"n":0}\n\ndata: {"n":9}\n\nevent: state\ndata: {"n":1}\n\n']).states).toEqual([{ n: 1 }]);
  });
});

describe("iconStateOf", () => {
  const NOW = 1_000_000;
  const listed = { listedAt: NOW };
  const asking = house("alpha", [lead("a", needs("permission", 5))]);
  const stuck = house("beta", [lead("b", needs("stuck", 3, { reason: "loop: Bash: npm test" }))]);
  const burning = house("gamma", [], { parcels: [parcel(48, { checks: "red", redAt: 2 })], parcelsAt: NOW });

  test("a_listed_town_with_nothing_loud_is_calm", () => {
    expect(iconStateOf(town([house("alpha", [lead("a")])], listed), null, NOW)).toBe("calm");
  });

  test("the_head_of_the_loud_tiers_gives_the_mark_ask_before_stuck_before_burning", () => {
    expect(iconStateOf(town([burning, stuck, asking], listed), null, NOW)).toBe("ask");
    expect(iconStateOf(town([burning, stuck], listed), null, NOW)).toBe("stuck");
    expect(iconStateOf(town([burning], listed), null, NOW)).toBe("burning");
  });

  test("a_quiet_entry_alone_is_calm", () => {
    const resting = house("alpha", [lead("a", needs("turn ended", 5))]);
    expect(iconStateOf(town([resting], listed), null, NOW)).toBe("calm");
  });

  test("a_terminal_only_ask_is_calm_and_a_terminal_only_stuck_one_is_stuck", () => {
    const quiet = house("alpha", [lead("a", { ...needs("permission", 5), terminalOnly: true })]);
    const lost = house("beta", [lead("b", { ...needs("stuck", 3, { reason: "loop: Bash: npm test" }), terminalOnly: true })]);
    expect(iconStateOf(town([quiet], listed), null, NOW)).toBe("calm");
    expect(iconStateOf(town([quiet, lost], listed), null, NOW)).toBe("stuck");
  });

  test("a_failing_session_list_with_nothing_loud_is_fog", () => {
    expect(iconStateOf(town([house("alpha", [lead("a")])], { listedAt: NOW - 60_000 }), null, NOW)).toBe("fog");
  });

  test("a_loud_thing_under_list_fog_keeps_its_mark", () => {
    expect(iconStateOf(town([asking], { listedAt: NOW - 60_000 }), null, NOW)).toBe("ask");
  });

  test("a_lost_server_is_fog_even_with_a_loud_thing_known", () => {
    expect(iconStateOf(town([asking], listed), NOW - 4_000, NOW)).toBe("fog");
  });

  test("no_town_yet_is_calm_until_the_server_is_lost", () => {
    expect(iconStateOf(null, null, NOW)).toBe("calm");
    expect(iconStateOf(null, NOW - 4_000, NOW)).toBe("fog");
  });
});

describe("watchTown", () => {
  /** A stand-in server: its first connection gets `frames`, 30 ms apart, and stays open; later ones get nothing. */
  async function streamServer(frames: string[]) {
    let connections = 0;
    const server = createServer((_req, res) => {
      connections++;
      res.writeHead(200, { "content-type": "text/event-stream" });
      if (connections > 1) return;
      void (async () => {
        for (const frame of frames) {
          res.write(frame);
          await new Promise((r) => setTimeout(r, 30));
        }
      })();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const stop = new AbortController();
    onTestFinished(() => {
      stop.abort();
      server.closeAllConnections();
      server.close();
    });
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, connections: () => connections, signal: stop.signal };
  }

  /** The app's log lines, kept off the test's output. */
  function logLines(): () => string[] {
    const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    onTestFinished(() => spy.mockRestore());
    return () => spy.mock.calls.map(([line]) => String(line));
  }

  const state = (n: number) => `event: state\ndata: {"n":${n}}\n\n`;
  const numberOf = (seen: { town: unknown }) => (seen.town as { n: number } | null)?.n;

  test("a_frame_that_does_not_parse_is_skipped_logged_once_and_the_connection_kept", async () => {
    const log = logLines();
    const s = await streamServer([state(1), "event: state\ndata: {not json\n\n", state(2), "event: state\ndata: [\n\n"]);
    const seen = watchTown(s.url, () => {}, s.signal);
    await until(() => numberOf(seen) === 2);
    await new Promise((r) => setTimeout(r, 100));
    expect(s.connections()).toBe(1);
    expect(seen.lostAt).toBeNull();
    expect(log().filter((line) => line.includes("doesn't parse"))).toHaveLength(1);
  });

  test("a_throw_from_the_listener_is_logged_and_the_connection_kept", async () => {
    const log = logLines();
    const s = await streamServer([state(1), state(2)]);
    const seen = watchTown(s.url, () => {
      if (numberOf(seen) === 1) throw new Error("tray gone");
    }, s.signal);
    await until(() => numberOf(seen) === 2);
    expect(s.connections()).toBe(1);
    expect(log().some((line) => line.includes("tray gone"))).toBe(true);
  });
});
