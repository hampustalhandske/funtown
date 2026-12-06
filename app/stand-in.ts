import type { AlertWords } from "./alerts.ts";
import type { IconState } from "./loud.ts";
import type { MenuLine } from "./menu.ts";

/**
 * Hidden mode's stand-in for the native parts, which never reach the Mac in a test. It holds what each would show (the
 * `icon`, the `menu`'s lines now, the `alerts` posted, `summon`: what registering the key gave, and `inFront`) and
 * offers the user's acts on them. `clickLine` and `clickAlert` give whether there was such a line or alert.
 */
export type StandIn = {
  icon: IconState;
  inFront: boolean;
  summon: boolean;
  click(): void;
  press(): void;
  readonly menu: MenuLine[];
  clickLine(label: string): boolean;
  alerts: (AlertWords & { key: string })[];
  clickAlert(key: string): boolean;
};

/** The stand-in over the main file's own acts: a left click, the key, the menu now, a line's click and an alert's click. */
export function standIn(acts: { click(): void; press(): void; menu(): MenuLine[]; runLine(line: MenuLine): void; openAlert(key: string): void }): StandIn {
  const native: StandIn = {
    icon: "calm",
    inFront: false,
    summon: true,
    click: acts.click,
    press: acts.press,
    get menu() {
      return acts.menu();
    },
    clickLine(label) {
      const line = acts.menu().find((l) => l.label === label && l.enabled && l.kind !== "separator");
      if (line) acts.runLine(line);
      return line !== undefined;
    },
    alerts: [],
    clickAlert(key) {
      if (!native.alerts.some((a) => a.key === key)) return false;
      acts.openAlert(key);
      return true;
    },
  };
  return native;
}
