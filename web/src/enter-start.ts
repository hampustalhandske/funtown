import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { useArmed, useCovered, useEnterTaken, useKey, useUndo } from "./keys.ts";
import type { EnterWait } from "./recommended-row.ts";

/**
 * Scrolls `pane` just enough to show its undo window's line and as much of the row above it as fits, the line first. Only
 * the pane scrolls: `scrollIntoView` would move the page too.
 */
function showSending(pane: HTMLElement) {
  const sending = pane.querySelector(".sending")!;
  const line = sending.getBoundingClientRect();
  // The box inside the border, which is the same all around; `clientHeight` would round it.
  const box = pane.getBoundingClientRect();
  const top = box.top + pane.clientTop;
  const bottom = box.bottom - pane.clientTop;
  const from = Math.max(sending.closest("li")!.getBoundingClientRect().top, line.bottom - (bottom - top));
  // Rounded so that the line's foot never stays past the edge.
  pane.scrollTop += Math.ceil(from < top ? from - top : Math.max(0, line.bottom - bottom));
}

/**
 * Enter on the What next pane in `box`: it starts the recommended step once the step has been ready for the arm rule's second,
 * through the undo window, at whose end all is checked again. A covered pane takes no Enter and counts no second.
 * `waits` gives the first reason why Enter starts nothing, with the second behind it (`armed`) or not; `request` is what the
 * open row would start (another one starts the second again and stops the window, as `stepChanged` does); `refuse` says a
 * reason, `say` a sentence and `clear` nothing in the key line; `touch` marks the pane touched and `send` starts.
 * When the window opens, the pane alone scrolls its `.sending` line into view.
 * Gives what waits in the undo window, `stop`, which drops it, and `cap`, whether Enter would start now.
 */
export function useEnterStart<T>({ box, waits, request, stepChanged, refuse, say, clear, touch, send }: {
  box: RefObject<HTMLElement | null>; waits: (armed: boolean) => EnterWait | undefined; request: T | undefined; stepChanged: boolean;
  refuse: (wait: EnterWait) => void; say: (words: string) => void; clear: () => void; touch: () => void; send: (request: T) => void;
}): { waiting: T | null; stop: () => void; cap: boolean } {
  const covered = useCovered(box);
  const enterTaken = useEnterTaken();
  // The end of an undo window that something else was open over: said once the pane shows again.
  const [missed, setMissed] = useState(false);
  const asked = JSON.stringify(request);
  const wait = waits(useArmed(!covered && waits(true) === undefined, asked));
  const [waiting, startUndo, , stop] = useUndo((what: T) => {
    if (covered) setMissed(true);
    else if (wait) refuse(wait);
    else send(what);
  }, true, true);
  useEffect(() => {
    if (!missed || covered) return;
    setMissed(false);
    say("Not started: something else was open over this pane.");
  }, [missed, covered]);
  const outdated = waiting !== null && (stepChanged || JSON.stringify(waiting) !== asked);
  useLayoutEffect(() => {
    if (!outdated) return;
    stop();
    say("Not started: the row changed.");
  }, [outdated]);
  useLayoutEffect(() => {
    if (waiting !== null) showSending(box.current!);
  }, [waiting !== null]);
  useKey("Enter", () => {
    if (covered) return;
    if (wait) return refuse(wait);
    if (request === undefined) return;
    touch();
    clear();
    startUndo(request);
  });
  return { waiting, stop, cap: !wait && !covered && !enterTaken };
}
