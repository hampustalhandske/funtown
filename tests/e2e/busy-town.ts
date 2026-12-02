import { askCard, lead, pr, red, town, waiting, withPrs } from "./stream.ts";

const MIN = 60_000;

/**
 * A town like a busy day, for the tests that measure what the page asks of the GPU: twelve houses with invented names, a
 * question card (the ask) from the first, a line of three at the castle (that ask and two more waiting leads), a burning house
 * (a failed PR, no lead working on it) and a pile of four finished PRs on the forecourt (stacked, as a pile from three is).
 * The rest of the houses have a working lead, or none, and every house's PR list has been read. Every name is made up and every folder is under `/work`.
 */
export function busyTown() {
  const names = ["harbour", "lantern", "orchard", "mill", "quarry", "willow", "cedar", "ember", "maple", "pebble", "thistle", "juniper"];
  const working = (n: number) => lead({ id: `w${n}`, name: `lead-w${n}`, kind: "background", shortId: `w${n}short` });
  const houses = names.map((project, i) => {
    // The line of three: harbour's asking lead, lantern's and orchard's waiting ones.
    if (i === 0) return withPrs(project, [waiting("a0", "lead-a0", Date.now() - 14 * MIN, { needs: "question" })], []);
    if (i < 3) return withPrs(project, [waiting(`a${i}`, `lead-a${i}`, Date.now() - (14 - 5 * i) * MIN, { needs: "turn ended" })], []);
    // The pile: four finished PRs from two working houses.
    if (i === 3) return withPrs(project, [working(i)], [pr(31), pr(32, { checks: "none" })]);
    if (i === 4) return withPrs(project, [working(i)], [pr(41), pr(42)]);
    // The fire: a failed PR, with no lead working on it.
    if (i === 5) return withPrs(project, [], [red(51)]);
    return withPrs(project, i % 3 === 0 ? [] : [working(i)], []);
  });
  return town(houses, [askCard("a0", "harbour")]);
}
