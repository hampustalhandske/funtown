import { useEffect, useMemo, useRef, useState } from "react";
import type { Town } from "../../server/types.ts";
import { inApp } from "./app-query.ts";
import { useKey } from "./keys.ts";
import { characters, type Entry, type Waiting } from "./urgency.ts";

export { characterEntries, needOf, urgencyList, type Entry, type PrEntry, type Tier, type Waiting } from "./urgency.ts";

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
 * Calls the sound, toast and system notification for each loud entry (tier 1, 2 or 3) that joins the
 * urgency list (new, or with a changed `since`) after the first town arrives. `loaded` is false before it
 * and while the page has lost the server: then nothing alerts and what was seen stays. Quiet entries (tier 4)
 * never alert, and one that turns loud later joins then. Never moves focus.
 * Gives the toasts to show and a way to drop one.
 */
export function useAlerts(waiting: Entry[], loaded: boolean, muted: boolean, open: (w: Entry) => void) {
  const seen = useRef<Map<string, number> | null>(null);
  const [toasts, setToasts] = useState<Entry[]>([]);
  useEffect(() => {
    if (!loaded) return;
    const before = seen.current;
    const loud = waiting.filter((w) => w.tier < 4);
    seen.current = new Map(loud.map((w) => [w.key, w.since]));
    if (!before) return;
    for (const w of loud) {
      if (before.get(w.key) === w.since) continue;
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

/** The "Needs you" list: one row per entry, in urgency order; quiet rows (tier 4) are drawn quieter. A PR row has the project, "#<n>" and its words. */
export function NeedsList({ waiting, onOpen }: { waiting: Entry[]; onOpen: (w: Entry) => void }) {
  const now = useNow(5000);
  if (waiting.length === 0) return null;
  return (
    <section className="needs-list" aria-label="Needs you">
      <h2>Needs you <span className="hint">Space: next</span></h2>
      <ol>
        {waiting.map((w) => (
          <li key={w.key} className={w.tier === 4 ? "quiet" : undefined}>
            <button type="button" onClick={() => onOpen(w)}>
              <span className="project">{w.project}</span> <span className="name">{w.kind === "pr" ? `#${w.number}` : w.name}</span>{" "}
              <span className="need">{w.need}</span> <span className="waited">{waited(w.since, now)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Toasts in the corner: buttons that open the panel on click and never take focus. */
export function Toasts({ toasts, onOpen }: { toasts: Entry[]; onOpen: (w: Entry) => void }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((w) => (
        <button key={w.key} type="button" className="toast" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => onOpen(w)}>
          <strong>{wordsOf(w).title}</strong>
          <span>{wordsOf(w).body}</span>
        </button>
      ))}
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
