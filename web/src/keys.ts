import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { pasted } from "./typed.ts";

/**
 * The layers Esc closes, topmost first: the undo window, a text box (made by the module itself, from the
 * focused element), the key sheet, a pane (the character panel, Settings, a pull request panel, What next, Morning,
 * the "I had to switch" box), the press (a classroom's pressed board), the classroom, the mark. One press closes one layer.
 */
export type LayerKind = "undo" | "text" | "sheet" | "pane" | "press" | "classroom" | "mark";
const RANK: Record<LayerKind, number> = { undo: 0, text: 1, sheet: 2, pane: 3, press: 4, classroom: 5, mark: 6 };

/** A layer a page registers; the text box layer is never registered, the module finds it in the focused element. */
type Layer = { id: string; kind: Exclude<LayerKind, "text">; close: () => void; character?: string; box: RefObject<HTMLElement | null> };
/** The page's latest urgency walk, read when Space is pressed. */
type Walk = { current: { list: { key: string }[]; current: string | null; open: (index: number) => void } };

/**
 * Takes what is typed on the page for a lead that is starting. `keeps` says whether it does now, asked at every press and
 * paste; `take` gets each key as a terminal gives it; `drop` ends it, at Esc. `button` is what started the lead and may
 * still have the focus: Enter there is the lead's too, and on any other button it is that button's.
 */
type Keeper = { keeps: () => boolean; take: (key: string) => void; drop: () => void; button: () => Element | null };

/** The open layers, oldest first. */
const layers: Layer[] = [];
/** The urgency walk the page registered, if any. */
let walk: Walk | null = null;
/** The single-character keys pages registered: per lowercased key the handlers, the latest registered last (it runs). */
const keys = new Map<string, (() => void)[]>();
/** How many layers have been opened, which numbers their ids. */
let opened = 0;
/** Who takes what is typed on the page while a lead starts (`keepKeys`), if anyone. */
let keeper: Keeper | null = null;
/** How long after its last key a sentence for a lead that failed to start is taken to go on (ms). */
const SENTENCE_MS = 1000;
/** When the last key of such a sentence came (on `performance.now()`'s clock), or null once it has ended. */
let lastTyped: number | null = null;
let listening = false;
/** The last key press, as it was before anything acted on it. */
let press: { at: number; name: string; elsewhere: boolean } | null = null;
/** The arm clocks of the cards on screen: each starts its second again on a restart. */
const armClocks = new Set<() => void>();
/** The sends waiting in an undo window, which Space sends at once, each with whether its window takes every page key (`useUndo`'s `alone`). */
const waitingSends = new Map<() => void, boolean>();
/** Told whenever a layer opens or closes. */
const layerWatchers = new Set<() => void>();

/** How long a card must be on screen, untouched by a restart, before Enter (or Q) may answer it. */
export const ARM_MS = 1000;
/** How long a send waits after Enter (or Q) before it goes, for Esc to stop it. */
export const UNDO_MS = 1500;

/** Whether `target` is inside a terminal, where every key, Esc included, is Claude's. */
const inTerminal = (target: EventTarget | null): boolean => target instanceof Element && target.closest(".terminal") !== null;

/** Inputs that are not text: a button, a checkbox, a radio and the like take Funtown's keys. */
const NOT_TEXT = ["button", "checkbox", "radio", "range", "color", "file", "image", "submit", "reset", "hidden"];

/** Whether `target` is a text box: a text input, a textarea, a select or a contenteditable. */
function textBox(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TEXT.includes(target.type);
  return target.matches("textarea, select, [contenteditable]:not([contenteditable=false])") || target.isContentEditable;
}

/** Whether `target` is something Enter presses (a button, a link, a summary): a Tab-focused one keeps its Enter. */
const presses = (target: EventTarget | null): boolean => target instanceof Element && target.closest("button, a[href], summary") !== null;

/** Whether `target` is somewhere typing goes (a text box, or a terminal), so Funtown takes no key there. */
export const typingPlace = (target: EventTarget | null): boolean => inTerminal(target) || textBox(target);

/** Whether `target` is a text box outside a terminal: a typing place that Esc leaves. */
export const inTextBox = (target: EventTarget | null): boolean => !inTerminal(target) && textBox(target);

/** Calls `changed` whenever the focus moves; gives what stops it. */
function watchFocus(changed: () => void): () => void {
  window.addEventListener("focusin", changed, true);
  window.addEventListener("focusout", changed, true);
  return () => {
    window.removeEventListener("focusin", changed, true);
    window.removeEventListener("focusout", changed, true);
  };
}

/** Whether a typing place has the keyboard, kept up to date as the focus moves. */
export const useTyping = (): boolean => useSyncExternalStore(watchFocus, () => typingPlace(document.activeElement));

/** Whether something that takes Enter itself has the keyboard: a typing place, or a button or link. */
export const useEnterTaken = (): boolean => useSyncExternalStore(watchFocus, () => typingPlace(document.activeElement) || presses(document.activeElement));

/** What Esc does for a press at `target`: closes the highest layer (the latest opened of its kind), or the focused text box. */
function escapeAction(target: EventTarget | null): (() => void) | undefined {
  const top = layers.reduce<Layer | undefined>((best, l) => (!best || RANK[l.kind] <= RANK[best.kind] ? l : best), undefined);
  // Focus leaves a text box and its text stays; the layers above the text box (the undo window) come first.
  if (textBox(target) && (!top || RANK[top.kind] > RANK.text)) return () => target.blur();
  return top?.close;
}

/**
 * The last key press on the page, if any: when (on `performance.now()`'s clock), the key's `name`, and whether something other
 * than the page under the panes takes it (a typing place, an open pane with its card, the key sheet, the undo window, or
 * the browser with Cmd, Ctrl or Option).
 */
export const lastPress = () => press;

/**
 * What Space does outside a typing place (Shift+Space with `back`): sends the undo windows waiting at once, then opens the
 * entry after the current one in the page's urgency walk, or the one before, but nothing after a window that takes every
 * page key. A closed card's "Next ask" calls it too.
 */
export function walkOn(back = false) {
  const waiting = [...waitingSends];
  for (const [send] of waiting) send();
  if (waiting.some(([, alone]) => alone)) return;
  if (!walk || walk.current.list.length === 0) return;
  const { list, current, open } = walk.current;
  const at = list.findIndex((w) => w.key === current);
  const size = list.length;
  open(back ? (at < 0 ? size - 1 : (at - 1 + size) % size) : (at + 1) % size);
}

/** What a terminal gives for this press (a character, Enter, Shift+Enter's new line, Backspace, Option+Backspace's word), or null for a press that types nothing or is the browser's. */
function typedBy({ key, shiftKey, altKey, metaKey, ctrlKey, isComposing, keyCode }: KeyboardEvent): string | null {
  if (metaKey || ctrlKey || isComposing || keyCode === 229) return null;
  if (key === "Enter") return shiftKey || altKey ? "\x1b\r" : "\r";
  if (key === "Backspace") return altKey ? "\x1b\x7f" : "\x7f";
  return key.length === 1 ? key : null;
}

/**
 * Gives the press to a lead that is starting, if it types something and the page keeps it; says whether the press is used up.
 * When the keeping ends in the middle of a sentence (the start failed), the rest of it acts on nothing either, until a
 * pause of `SENTENCE_MS`, Esc, a click or a key in a typing place.
 */
function kept(event: KeyboardEvent): boolean {
  // Asked first at every press: one in a typing place is what ends the keeping.
  const keeps = keeper?.keeps();
  if (typingPlace(event.target)) lastTyped = null;
  const now = performance.now();
  if (!keeper || (!keeps && (lastTyped === null || now - lastTyped > SENTENCE_MS)) || typingPlace(event.target)) return false;
  const key = typedBy(event);
  if (key === null || (event.key === "Enter" && presses(event.target) && event.target !== keeper.button())) return false;
  event.preventDefault();
  // A held Enter is still the one that started the lead.
  if (event.repeat && event.key === "Enter") return true;
  lastTyped = now;
  if (keeps) keeper.take(key);
  return true;
}

function onPaste(event: ClipboardEvent) {
  const text = event.clipboardData?.getData("text/plain");
  if (!text || !keeper?.keeps() || typingPlace(event.target)) return;
  event.preventDefault();
  keeper.take(pasted(text));
}

function onKeyDown(event: KeyboardEvent) {
  const covered = layers.some((l) => RANK[l.kind] <= RANK.pane);
  press = { at: performance.now(), name: event.key, elsewhere: covered || typingPlace(event.target) || event.metaKey || event.ctrlKey || event.altKey };
  if (kept(event)) return;
  // The browser's own keys, a composition or dead key in progress, and a held key are never Funtown's.
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.isComposing || event.key === "Dead" || event.keyCode === 229 || event.repeat) return;
  if (inTerminal(event.target)) return;
  if (event.key === "Escape") {
    if (event.shiftKey) return;
    keeper?.drop();
    lastTyped = null;
    const close = escapeAction(event.target);
    if (!close) return;
    event.preventDefault();
    close();
    return;
  }
  if (event.key === " ") {
    // Space is Funtown's wherever it is not typing; it never scrolls or presses a focused button.
    if (typingPlace(event.target)) return;
    event.preventDefault();
    walkOn(event.shiftKey);
    return;
  }
  // A letter, digit or sign by the character typed (so any layout works); Shift is only the way to type "?", never a letter's.
  if (typingPlace(event.target) || (event.shiftKey && /^[a-z]$/i.test(event.key))) return;
  if (event.key === "Enter" && presses(event.target)) return;
  const run = keys.get(event.key.toLowerCase())?.at(-1);
  if (!run) return;
  event.preventDefault();
  if ([...waitingSends.values()].includes(true)) return;
  run();
}

/** Whether the keyboard made this click: its `detail`, the mouse's click count, is then 0. */
export const byKeyboard = (click: { detail: number }): boolean => click.detail === 0;

/** A mouse click leaves no button focused, so a later Space or Enter never presses it again; Tab-focus and Enter work as usual. */
function onClick(event: MouseEvent) {
  if (byKeyboard(event)) return;
  lastTyped = null;
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("button");
  if (button && document.activeElement === button) button.blur();
}

/** Starts every card's second again: an Enter meant for a text box, the terminal or another app never answers a card. */
const restartArm = () => armClocks.forEach((restart) => restart());

/** Starts the page's key listeners, once. */
function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("paste", onPaste, true);
  window.addEventListener("click", onClick);
  // Focus leaving a typing place, and the window coming to the front (by focus or by its tab being shown).
  window.addEventListener("focusout", (event) => typingPlace(event.target) && restartArm(), true);
  window.addEventListener("focus", (event) => event.target === window && restartArm());
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && restartArm());
}

/**
 * Makes `by` the page's keeper: while it keeps, characters (with Option too), Space, Enter, Backspace and pastes go to it and
 * act on nothing; the arrows, Tab, typing places and Enter on another button work as ever. Gives what ends it.
 */
export function keepKeys(by: Keeper): () => void {
  listen();
  keeper = by;
  return () => void (keeper = null);
}

/**
 * The open panes and the key sheet, oldest first. An `id` names one opening, so the same pane closed and opened again has a
 * new one; `character` is whose panel it is.
 */
export const openPanes = (): { id: string; character?: string }[] =>
  layers.filter(({ kind }) => kind === "pane" || kind === "sheet").map(({ id, character }) => ({ id, character }));

/** The id, as `openPanes` gives it, of the open pane that `element` is in; undefined for none, or for a pane that gave `useLayer`'s ref to no element. */
export const paneOf = (element: Element | null): string | undefined => layers.find(({ box }) => element !== null && box.current?.contains(element))?.id;

/** Closes the pane with this `id` of `openPanes`, if it is still open. */
export const closePane = (id: string): void => layers.find((l) => l.id === id)?.close();

/** Closes every pane of `openPanes`, the key sheet too. */
export const closePanes = (): void => openPanes().forEach(({ id }) => closePane(id));

/**
 * Makes a layer of `kind` for as long as `open` is true: Esc closes the topmost layer with `close`, one per press.
 * The latest layer opened of a kind closes first, and a layer keeps its place when `close` changes.
 * A character's panel gives its `character`'s id, which `openPanes` tells. Gives a ref for the layer's element, which
 * `paneOf` finds the layer by.
 */
export function useLayer(kind: Layer["kind"], open: boolean, close: () => void, character?: string): RefObject<HTMLElement | null> {
  const latest = useRef(close);
  latest.current = close;
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    listen();
    const layer: Layer = { id: String(++opened), kind, close: () => latest.current(), character, box };
    layers.push(layer);
    layerWatchers.forEach((changed) => changed());
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      layerWatchers.forEach((changed) => changed());
    };
  }, [kind, open, character]);
  return box;
}

function watchLayers(changed: () => void): () => void {
  layerWatchers.add(changed);
  return () => void layerWatchers.delete(changed);
}

/** Whether the key sheet, or a pane opened later, is over the pane whose `useLayer` gave `box`; kept up to date as they open and close. */
export const useCovered = (box: RefObject<HTMLElement | null>): boolean =>
  useSyncExternalStore(watchLayers, () => {
    const mine = layers.findIndex((l) => l.box === box);
    return layers.some((l, i) => l.kind === "sheet" || (l.kind === "pane" && i > mine));
  });

/**
 * Registers the urgency list Space walks: Space opens the entry after `current`, Shift+Space the one before it,
 * wrapping; with `current` not in the list they open the first and the last. Does nothing on an empty list.
 */
export function useWalk<T extends { key: string }>(list: T[], current: string | null, open: (entry: T) => void): void {
  const now = { list, current, open: (i: number) => open(list[i]) };
  const latest = useRef(now);
  latest.current = now;
  useEffect(() => {
    listen();
    walk = latest;
    return () => {
      if (walk === latest) walk = null;
    };
  }, []);
}

/**
 * Makes `run` the answer to the character `key` ("m", "?") while `enabled`, outside typing places and without
 * Cmd, Ctrl or Option. Matched by the character typed, so any layout works. With several registered for one key
 * the latest runs; the key does nothing else (the browser never sees it).
 */
export function useKey(key: string, run: () => void, enabled = true): void {
  const latest = useRef(run);
  latest.current = run;
  // In the commit that shows the change (a card's Enter cap), so the key works as soon as it is shown.
  useLayoutEffect(() => {
    if (!enabled) return;
    listen();
    const name = key.toLowerCase();
    const mine = () => latest.current();
    keys.set(name, [...(keys.get(name) ?? []), mine]);
    return () => {
      keys.set(name, (keys.get(name) ?? []).filter((h) => h !== mine));
    };
  }, [key, enabled]);
}

/**
 * Whether a card, or What next's recommended row, is armed, so a key may act on it: true once ARM_MS have passed since the
 * latest of `taking` turning true (it takes keys: a card appeared, or became the only open one in its pane), `what` changing
 * (what the key would do, for one that can change in place), focus leaving a typing place and the window coming to the
 * front; never while `taking` is false.
 */
export function useArmed(taking: boolean, what = ""): boolean {
  // What it settled on and not only that it did, so the render that brings another `what` is never armed.
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    if (!taking) return;
    listen();
    let timer = setTimeout(() => setSettled(what), ARM_MS);
    const restart = () => {
      setSettled(null);
      clearTimeout(timer);
      timer = setTimeout(() => setSettled(what), ARM_MS);
    };
    armClocks.add(restart);
    return () => {
      armClocks.delete(restart);
      clearTimeout(timer);
      setSettled(null);
    };
  }, [taking, what]);
  return taking && settled === what;
}

/**
 * The undo window: `start(what)` holds `what` for UNDO_MS, then gives it to `send`. Meanwhile it is the top Esc layer
 * (Esc drops it) and Space sends it at once. With `alone` the window takes every page key: Space then walks nowhere and the
 * others do nothing. Gives what is waiting (null when nothing is), `start`, whether the
 * window was cancelled, and `stop`, which drops what is waiting; a caller that goes away drops what is waiting. With `enabled` false the window is cancelled: what
 * waits is dropped, neither the timer nor Space sends it, and `cancelled` is true until `enabled` is true again.
 */
export function useUndo<T>(send: (what: T) => void, enabled = true, alone = false): [T | null, (what: T) => void, boolean, () => void] {
  const [waiting, setWaiting] = useState<{ what: T } | null>(null);
  const [cancelled, setCancelled] = useState(false);
  // Set while rendering, so no frame shows the window gone without `cancelled`.
  if (!enabled && waiting) {
    setWaiting(null);
    setCancelled(true);
  }
  if (enabled && cancelled) setCancelled(false);
  const latest = useRef(send);
  latest.current = send;
  const on = useRef(enabled);
  on.current = enabled;
  const stop = useCallback(() => setWaiting(null), []);
  useLayer("undo", waiting !== null, stop);
  useEffect(() => {
    if (!waiting) return;
    let gone = false;
    const go = () => {
      if (gone || !on.current) return;
      gone = true;
      setWaiting(null);
      latest.current(waiting.what);
    };
    waitingSends.set(go, alone);
    const timer = setTimeout(go, UNDO_MS);
    return () => {
      waitingSends.delete(go);
      clearTimeout(timer);
    };
  }, [waiting, alone]);
  return [waiting && waiting.what, useCallback((what: T) => setWaiting({ what }), []), cancelled, stop];
}
