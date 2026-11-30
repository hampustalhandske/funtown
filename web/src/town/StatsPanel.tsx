import type { ReactNode } from "react";
import type { Stats } from "../../../server/types.ts";
import { prCoin, usageCoin, type PrCoin, type UsageCoin } from "../stats.ts";
import { lightAt } from "./light.ts";

/** A small ink icon on a 24-unit grid; `children` are its strokes. */
const Ic = ({ children }: { children: ReactNode }) => (
  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">{children}</svg>
);

const ICONS = {
  parcel: <Ic><path d="M4 8.5 12 5l8 3.5v8L12 20l-8-3.5z" /><path d="M4 8.5 12 12l8-3.5M12 12v8" /><path className="str" d="M8 6.7l8 3.6" /><path className="str" d="M10.3 4.6c-1.6-1.7-3.6-.5-2.4.9 1 .9 2.9.8 4.1.5 1.2.3 3.1.4 4.1-.5 1.2-1.4-.8-2.6-2.4-.9" /></Ic>,
  crates: <Ic><rect x="3.5" y="12" width="8" height="7.5" rx="1" /><rect x="12.5" y="12" width="8" height="7.5" rx="1" /><rect x="8" y="4.5" width="8" height="7.5" rx="1" /><path d="M3.5 15.7h8M12.5 15.7h8M8 8.2h8" /></Ic>,
  hourglass: <Ic><path d="M6.5 3.5h11M6.5 20.5h11" /><path d="M7.5 3.5c0 4.5 4.5 5.5 4.5 8.5s-4.5 4-4.5 8.5M16.5 3.5c0 4.5-4.5 5.5-4.5 8.5s4.5 4 4.5 8.5" /><path className="sand" d="M9.4 18.6c.9-1.6 4.3-1.6 5.2 0" /></Ic>,
  week: <Ic><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /><circle className="dot" cx="7.5" cy="13" r=".9" /><circle className="dot" cx="10.5" cy="13" r=".9" /><circle className="dot" cx="13.5" cy="13" r=".9" /><circle className="dot" cx="16.5" cy="13" r=".9" /><circle className="dot" cx="7.5" cy="16.5" r=".9" /><circle className="dot" cx="10.5" cy="16.5" r=".9" /><circle className="dot" cx="13.5" cy="16.5" r=".9" /></Ic>,
  reset: <Ic><path d="M18.5 12a6.5 6.5 0 1 1-2-4.7" /><path d="M17 3.8v3.9h-3.9" /></Ic>,
  clock: <Ic><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Ic>,
  cloud: <Ic><path d="M7.5 17.5h9a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 7.3 9.6 4 4 0 0 0 7.5 17.5z" /><path d="M5 20 19 5" /></Ic>,
};

/**
 * A coin with its tag and its hover card: `picture` is drawn on the coin, `numbers` on the tag before the age.
 * Its name for a screen reader is its hover card's sentences. A click doesn't focus it: a focused coin keeps its hover card open.
 */
function CoinRow({ coin, low = false, picture, numbers }: { coin: PrCoin | UsageCoin; low?: boolean; picture: ReactNode; numbers: ReactNode }) {
  return (
    <div className={`coin-row ${coin.state}${low ? " low" : ""}`} tabIndex={0} role="img" aria-label={coin.sentences.join(" ")} onMouseDown={(event) => event.preventDefault()}>
      <div className="coin">{picture}</div>
      <div className="tag">
        {numbers}
        {coin.age !== undefined && <span className="age">{ICONS.clock}{coin.age}</span>}
      </div>
      <div className="card" aria-hidden="true">{coin.sentences.map((sentence) => <p key={sentence}>{sentence}</p>)}</div>
    </div>
  );
}

/** The parcel coin: the PRs merged today and in all. */
function ParcelCoin({ coin }: { coin: PrCoin }) {
  return (
    <CoinRow
      coin={coin}
      picture={<>{ICONS.parcel}{coin.cloud && <span className="coin-badge">{ICONS.cloud}</span>}</>}
      numbers={<><span className="num">{coin.today ?? "–"}</span>{coin.total !== undefined && <span className="mini num">{ICONS.crates}{coin.total}</span>}</>}
    />
  );
}

/** The circumference of a ring of radius 17.2, the ring's dash length for a whole window. */
const RING = 2 * Math.PI * 17.2;

/** A usage coin: the share left of one window, with a ring of that share round the coin, none at 0%. */
function UsageCoinRow({ coin, icon }: { coin: UsageCoin; icon: ReactNode }) {
  const { left } = coin;
  return (
    <CoinRow
      coin={coin}
      low={coin.low}
      picture={
        <>
          <svg className="ring" viewBox="0 0 41 41" aria-hidden="true">
            <circle className="bg" cx="20.5" cy="20.5" r="17.2" />
            {left !== undefined && left > 0 && <circle className="fg" cx="20.5" cy="20.5" r="17.2" strokeDasharray={`${((RING * left) / 100).toFixed(1)} ${RING.toFixed(1)}`} />}
          </svg>
          {icon}
          {coin.state === "reset" && <span className="coin-badge">{ICONS.reset}</span>}
        </>
      }
      numbers={<span className="num">{left === undefined ? "–" : `${left}%`}</span>}
    />
  );
}

/**
 * The stats panel: round coins down the town's top-left corner, numbers and pictures only, with words in a hover card on
 * hover or keyboard focus. `now` is the page's clock, which judges every number's age; it dims at night by the town's own light.
 */
export function StatsPanel({ stats, now }: { stats: Stats; now: number }) {
  const night = lightAt(new Date(now)).band === "night";
  return (
    <div className={`stats${night ? " night" : ""}`} role="group" aria-label="Stats">
      <ParcelCoin coin={prCoin(stats.prs, now)} />
      <UsageCoinRow coin={usageCoin(stats.usage.fiveHour, "fiveHour", now)} icon={ICONS.hourglass} />
      <UsageCoinRow coin={usageCoin(stats.usage.sevenDay, "sevenDay", now)} icon={ICONS.week} />
    </div>
  );
}
