/** What the What next pane says of its house above the rows: the two lines, and why there is no next step. */
import type { House } from "../../server/types.ts";
import { lastWords, planLineWords, type NoStep } from "./pane-words.ts";
import { PlanStands, type PlanShown } from "./PlanStands.tsx";

/**
 * What last happened in `house` and where its plan stands, with a dashed rule under them; nothing with neither. A plan's line
 * has the button that shows its specs, as `planShown` says. `now` is the page's clock.
 */
export function StandsLines({ house, now, planShown }: { house: House; now: number; planShown: PlanShown }) {
  const last = lastWords(house, now);
  const plan = planLineWords(house, now);
  if (!last && !plan) return null;
  return (
    <div className="lines">
      {last && (
        <p>
          {last.map((part) => (typeof part === "string" ? part : <a key={part.url} href={part.url} target="_blank" rel="noopener noreferrer">{part.words}</a>))}
        </p>
      )}
      {plan && (house.plan
        ? <PlanStands plan={house.plan} project={house.project} now={now} {...plan} {...planShown} />
        : <p className={plan.old ? "stands old" : "stands"}>{plan.words}</p>)}
    </div>
  );
}

/** The plain note of a plan with no next step, and under it the open PRs as buttons; `onPr` opens a PR's pane. */
export function NoStepNote({ noStep, onPr }: { noStep: NoStep; onPr: (number: number) => void }) {
  return (
    <div className="no-step">
      <p>{noStep.words}</p>
      {noStep.prs.map((pr) => (
        <button key={pr.number} type="button" onClick={() => onPr(pr.number)}>{pr.words}</button>
      ))}
      {noStep.more > 0 && <p className="more">and {noStep.more} more</p>}
    </div>
  );
}
