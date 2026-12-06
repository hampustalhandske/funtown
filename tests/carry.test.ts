import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";
import { CARRIED, PAGE_MODULES } from "../app/forge.config.js";

const ROOT = join(import.meta.dirname, "..");
const APP = join(ROOT, "app");

/**
 * The relative files `file` loads when it runs: each `import` and `export ... from` of a `./` or `../` path, read by
 * TypeScript's parser, never an `import type` or `export type`, which Node's type stripping erases. An
 * `import { type X }` still loads its file, so it counts.
 */
function runtimeImports(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  const loaded = source.statements.flatMap((s) => {
    if (ts.isImportDeclaration(s) && !s.importClause?.isTypeOnly) return [s.moduleSpecifier];
    if (ts.isExportDeclaration(s) && !s.isTypeOnly && s.moduleSpecifier) return [s.moduleSpecifier];
    return [];
  });
  return loaded.map((specifier) => (specifier as ts.StringLiteral).text).filter((path) => /^\.{1,2}\//.test(path)).map((path) => resolve(dirname(file), path));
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
