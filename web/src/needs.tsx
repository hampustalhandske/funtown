import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Character, Town } from "../../server/types.ts";
import { inApp } from "./app-query.ts";
import { useKey } from "./keys.ts";
import { alertsOf, characters, isFinished, isLoud, type Entry, type Heard, type Waiting } from "./urgency.ts";

const MUTE_KEY = "funtown-muted";
const TOAST_MS = 8000;

/** A character with a letter, and where to find it: what M walks. */
export type Lettered = Pick<Waiting, "key" | "lead" | "id" | "cwd">;

/**
 * Makes M open the pane of the character with the newest letter, then the next newest, wrapping (letters of one time
 * keep the town's order); `current` is the open pane's `lead/id` (when it has no letter, M opens the newest). Keeps no
 * "read" memory, and sends and marks nothing.
 */
export function useLetterKey(town: Town | null, current: string | null, open: (entry: Lettered) => void): void {
  useKey("m", () => {
    const list = [...characters(town)]
      .filter(({ c }) => c.letter !== undefined)
      .sort((a, b) => b.c.letter! - a.c.letter!)
      .map(({ c, house, lead }): Lettered => ({ key: `${lead}/${c.id}`, lead, id: c.id, cwd: house.cwd }));
    if (list.length === 0) return;
    open(list[(list.findIndex((l) => l.key === current) + 1) % list.length]);
  });
}

/**
 * Date.now(), refreshed every `everyMs`, so a waiting time shown with it stays about right. A new `frame` (the town
 * as it arrives) takes the time afresh in the same render, so a frame is judged by the clock of its arrival.
 */
export function useNow(everyMs: number, frame?: unknown): number {
  const [tick, setTick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return useMemo(() => Date.now(), [tick, frame]);
}

/** "3m" style wait text for a character waiting since `since`. */
export function waited(since: number, now: number): string {
  if (!Number.isFinite(since)) return "";
  const s = Math.max(0, Math.round((now - since) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

/** What `c` says once it has finished its turn (see `isFinished`): "finished 5m ago", or "finished" with the time unknown; null for any other. */
export function finishedWords(c: Character, terminalOnly: boolean, now: number): string | null {
  if (!isFinished(c, terminalOnly)) return null;
  const age = waited(c.since ?? Infinity, now);
  return age ? `finished ${age} ago` : "finished";
}

/** Two soft notes picked from the project's name. */
function notesFor(project: string): [number, number] {
  let h = 0;
  for (const ch of project) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const scale = [523.25, 587.33, 659.25, 783.99, 880];
  return [scale[h % scale.length], scale[(h >>> 4) % scale.length] * 1.25];
}

let audio: AudioContext | null = null;

/** Plays the project's two-note chime, quietly. Does nothing when audio isn't available. */
function chime(project: string): void {
  if (typeof AudioContext === "undefined") return;
  audio ??= new AudioContext();
  const ctx = audio;
  void ctx.resume();
  notesFor(project).forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + i * 0.18;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.45);
  });
}

/** The mute flag, kept in localStorage when it can be. */
export function useMute(): [boolean, () => void] {
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () => {
    const next = !muted;
    setMuted(next);
    try {
      localStorage.setItem(MUTE_KEY, next ? "1" : "0");
    } catch {
      // not persisted
    }
  };
  return [muted, toggle];
}

/**
 * Calls the sound, toast and system notification for each entry `alertsOf` gives (the app's rule too). `loaded` is
 * false before the first town and while the page has lost the server. Never moves focus. Gives the toasts to show and
 * a way to drop one.
 */
export function useAlerts(waiting: Entry[], loaded: boolean, muted: boolean, open: (w: Entry) => void) {
  const heard = useRef<Heard | null>(null);
  const [toasts, setToasts] = useState<Entry[]>([]);
  useEffect(() => {
    const { alert, seen } = alertsOf(heard.current, waiting, loaded);
    heard.current = seen;
    for (const w of alert) {
      if (!muted) chime(w.project);
      setToasts((all) => [...all.filter((t) => t.key !== w.key), w]);
      setTimeout(() => setToasts((all) => all.filter((t) => t !== w)), TOAST_MS);
      try {
        // Inside the app the app posts the system alert, so the page posts none.
        if (!inApp() && typeof Notification !== "undefined" && Notification.permission === "granted") {
          const say = wordsOf(w);
          const n = new Notification(say.title, { body: say.body });
          n.onclick = () => {
            window.focus();
            open(w);
            n.close();
          };
        }
      } catch (error) {
        // some browsers only allow notifications from a service worker and throw a TypeError
        if (!(error instanceof TypeError)) throw error;
      }
    }
  }, [waiting.map((w) => `${w.key}@${w.since}@${w.tier}`).join(), loaded]);
  return { toasts, drop: (w: Entry) => setToasts((all) => all.filter((t) => t !== w)) };
}

/**
 * What a toast or notification says for `w`: "<name> needs you" over "<project>: <need>"; for a PR, over its title,
 * "<project> is burning: #<n> checks failed" (tier 3) or "<project>: #<n> <its words>" (a quiet entry).
 */
function wordsOf(w: Entry): { title: string; body: string } {
  if (w.kind === "character") return { title: `${w.name} needs you`, body: `${w.project}: ${w.need}` };
  return { title: w.tier === 3 ? `${w.project} is burning: #${w.number} checks failed` : `${w.project}: #${w.number} ${w.need}`, body: w.title };
}

/**
 * The list of what waits: one row per entry, in urgency order; quiet rows (tier 4) are drawn quieter, one left to its
 * terminal says terminal-only, and a finished turn says "finished". A PR row has the project, "#<n>" and its words. With
 * anything loud (tiers 1 to 3) it is the red "Needs you", with quiet entries alone the grey "Waiting".
 */
export function NeedsList({ waiting, onOpen }: { waiting: Entry[]; onOpen: (w: Entry) => void }) {
  const now = useNow(5000);
  if (waiting.length === 0) return null;
  const loud = waiting.some(isLoud);
  const title = loud ? "Needs you" : "Waiting";
  return (
    <section className={`needs-list${loud ? "" : " calm"}`} aria-label={title}>
      <h2>{title} <span className="hint">Space: next</span></h2>
      <ol>
        {waiting.map((w) => (
          <li key={w.key} className={w.tier === 4 ? "quiet" : undefined}>
            <button type="button" onClick={() => onOpen(w)}>
              <span className="project">{w.project}</span> <span className="name">{w.kind === "pr" ? `#${w.number}` : w.name}</span>{" "}
              {w.kind === "character" && w.terminalOnly && <><span className="kind">terminal-only</span>{" "}</>}
              <span className="need">{w.kind === "character" && w.finished ? "finished" : w.need}</span> <span className="waited">{waited(w.since, now)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The corner, read out as it changes: toasts, which are buttons that open the panel on click and never take focus, and under them `children`. */
export function Toasts({ toasts, onOpen, children }: { toasts: Entry[]; onOpen: (w: Entry) => void; children: ReactNode }) {
  return (
    <div className="corner" role="status" aria-live="polite" aria-atomic="false">
      <div className="toasts">
        {toasts.map((w) => (
          <button key={w.key} type="button" className="toast" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => onOpen(w)}>
            <strong>{wordsOf(w).title}</strong>
            <span>{wordsOf(w).body}</span>
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

/** Header button asking for system-notification permission; hidden once decided or unsupported. */
export function NotifyButton() {
  const [permission, setPermission] = useState(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));
  if (permission !== "default" || inApp()) return null;
  return (
    <button
      type="button"
      onClick={() => {
        void Notification.requestPermission().then(setPermission);
      }}>
      Allow pop-ups
    </button>
  );
}
