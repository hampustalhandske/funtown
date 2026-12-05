import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shellQuote } from "../server/shell-quote.ts";

const SOURCE = join(import.meta.dirname, "fake-launchctl.cjs");

/** One call to the fake: its arguments after the program name, and whether the job was loaded when it came. */
export type LaunchctlCall = { argv: string[]; loaded: boolean };

/** A fake `launchctl` executable in its own temp folder; the tests steer it and read its calls through files there (see fake-launchctl.cjs). */
export class FakeLaunchctl {
  /** Path of the executable to pass as `FUNTOWN_LAUNCHCTL`. */
  readonly path: string;
  private readonly dir: string;
  private constructor(dir: string) {
    this.dir = dir;
    this.path = join(dir, "launchctl");
  }
  /** Creates a fake with no job loaded. */
  static create(): FakeLaunchctl {
    const dir = mkdtempSync(join(tmpdir(), "funtown-fake-launchctl-"));
    const f = new FakeLaunchctl(dir);
    writeFileSync(f.path, `#!/bin/sh\nexec ${shellQuote(process.execPath)} ${shellQuote(SOURCE)} ${shellQuote(dir)} "$@"\n`);
    chmodSync(f.path, 0o755);
    return f;
  }
  /** Sets whether the job is loaded. */
  loaded(on: boolean): this {
    if (on) writeFileSync(join(this.dir, "loaded"), "");
    else rmSync(join(this.dir, "loaded"), { force: true });
    return this;
  }
  /** True while the job is loaded. */
  isLoaded(): boolean {
    return existsSync(join(this.dir, "loaded"));
  }
  /** Makes `bootout` leave the job loaded for `ms` after it returns (0 turns it off). */
  delayBootout(ms: number): this {
    if (ms > 0) writeFileSync(join(this.dir, "bootout-delay"), String(ms));
    else rmSync(join(this.dir, "bootout-delay"), { force: true });
    return this;
  }
  /** Makes `bootstrap` fail. */
  failBootstrap(on = true): this {
    if (on) writeFileSync(join(this.dir, "bootstrap-fail"), "");
    else rmSync(join(this.dir, "bootstrap-fail"), { force: true });
    return this;
  }
  /** Every call so far, oldest first. */
  calls(): LaunchctlCall[] {
    const f = join(this.dir, "calls.jsonl");
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  }
  /** The first word of each call that changed something (`bootout`, `bootstrap`), oldest first; `print` asks are left out. */
  changes(): string[] {
    return this.calls().map((c) => c.argv[0]).filter((a) => a !== "print");
  }
}
