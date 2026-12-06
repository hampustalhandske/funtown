import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { expect, test } from "vitest";
import { CARRIED, PAGE_MODULES } from "../app/forge.config.js";

const ROOT = join(import.meta.dirname, "..");
const APP = join(ROOT, "app");

/**
 * The relative files `file` loads when it runs: each `import ... from "./x"` or `import "./x"`, never an `import type`,
 * which Node's type stripping erases. An `import { type X }` still loads its file, so it counts.
 */
function runtimeImports(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const found = text.matchAll(/^import\s+(?:(?!type\s)[^"';]*?\s+from\s+)?["'](\.{1,2}\/[^"']+)["']/gm);
  return [...found].map((m) => resolve(dirname(file), m[1]));
}

/** Every file the main file loads, followed through the files those load, the main file first. */
function loadedByMain(): string[] {
  const seen = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const next of runtimeImports(file)) walk(next);
  };
  walk(join(APP, "main.ts"));
  return [...seen];
}

test("every_file_the_main_file_loads_is_carried_into_the_packed_app", () => {
  // Breaks when the main file (or a file it loads) imports a file the packed app wouldn't have, which would crash only there.
  const uncarried = loadedByMain().filter((file) =>
    file.startsWith(`${APP}/`) ? !CARRIED.includes(relative(APP, file)) : !PAGE_MODULES.includes(relative(ROOT, file)),
  );
  expect(uncarried.map((file) => relative(ROOT, file))).toEqual([]);
});
