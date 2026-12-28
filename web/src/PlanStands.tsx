/** Line 2 of the What next pane in a house with a plan: the line, the button and key P, and the plan's specs they show. */
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Plan } from "../../server/plan.ts";
import { useKey } from "./keys.ts";
import type { Named } from "./pane-words.ts";
import { planList } from "./plan-words.ts";

/** Whether the plan's specs are shown, which the page keeps over its panes, and what sets it. */
export type PlanView = { isShown: boolean; setShown: (shown: boolean) => void };

/**
 * The specs of `plan` in `project`, one row each, and the foot with the file's age. The list scrolls in itself, to its
 * current spec when it is shown and when that spec's place or the plan's name changes, and to its top with no current spec.
 */
function PlanList({ id, plan, project, now }: { id: string; plan: Plan; project: string; now: number }) {
  const { old, rows, from } = planList(plan, project, now);
  const list = useRef<HTMLOListElement>(null);
  const current = rows.findIndex((r) => r.current);
  useLayoutEffect(() => {
    const ol = list.current!;
    const row = ol.querySelector<HTMLElement>('[aria-current="step"]');
    // Only the list's own scroll: `scrollIntoView` would move the pane too.
    ol.scrollTop = row ? Math.min(row.offsetTop, Math.max(ol.scrollTop, row.offsetTop + row.offsetHeight - ol.clientHeight)) : 0;
  }, [current, plan.name]);
  return (
    <div id={id} className={old ? "plan-list old" : "plan-list"}>
      {/* The role keeps it a list for VoiceOver, which drops one drawn without markers. */}
      <ol ref={list} role="list" aria-label="The plan's specs">
        {rows.map((r) => (
          <li key={r.number} className={[r.current && "current", r.ended].filter(Boolean).join(" ") || undefined} aria-current={r.current ? "step" : undefined}>
            <span className="number">{r.number}</span>{" "}
            <span className="what">
              <bdi className="name">{r.name}</bdi>
              {r.tag && <>{" "}<span className={r.tag === "now" ? "tag" : "tag past"}>{r.tag}</span></>}
            </span>{" "}
            <span className={`chip ${r.chip}`}>{r.state}</span>
          </li>
        ))}
      </ol>
      <p className="plan-from">{from} <kbd>P</kbd> folds it.</p>
    </div>
  );
}

/** Line 2 of the pane, grey when `old`: its `words`, each of the file's names isolated, and `children` after them. */
export function StandsLine({ words, old, children }: { words: Named[]; old: boolean; children?: ReactNode }) {
  return (
    <p className={old ? "stands old" : "stands"}>
      {words.map((part, i) => (typeof part === "string" ? part : <bdi key={i}>{part.name}</bdi>))}
      {children}
    </p>
  );
}

/** Line 2 with the button that shows the list under it; the key P does the same. */
export function PlanStands({ plan, project, now, words, old, isShown, setShown }: { plan: Plan; project: string; now: number; words: Named[]; old: boolean } & PlanView) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const toggle = () => {
    // Drawn before the pane is scrolled to it.
    flushSync(() => setShown(!isShown));
    if (!isShown) box.current?.scrollIntoView({ block: "nearest" });
  };
  useKey("p", toggle);
  return (
    <div ref={box} className="plan-stands">
      <StandsLine words={words} old={old}>
        {" "}
        <button type="button" aria-expanded={isShown} aria-controls={isShown ? id : undefined} onClick={toggle}><kbd>P</kbd> plan</button>
      </StandsLine>
      {isShown && <PlanList id={id} plan={plan} project={project} now={now} />}
    </div>
  );
}
