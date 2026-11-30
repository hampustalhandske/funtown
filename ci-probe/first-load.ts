// Temporary: times every step of a page load, for two builds in turn, each in a fresh Chromium. The first load of a run is
// the cold one; odd samples load the branch first, even ones main. Prints numbers only.
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium } from "@playwright/test";
import { house, lead, town } from "../tests/e2e/stream.ts";

const [sample, branchDist, mainDist] = [Number(process.argv[2]), process.argv[3], process.argv[4]];
const dists: Record<string, string> = { branch: branchDist, main: mainDist };
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
const ports: Record<string, number> = { branch: 4831, main: 4832 };
for (const v of ["branch", "main"]) {
  await new Promise<void>((r) => createServer((q, s) => {
    const f = join(dists[v], q.url === "/" ? "index.html" : q.url!.split("?")[0]);
    if (!existsSync(f)) return void s.writeHead(404).end();
    s.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" }).end(readFileSync(f));
  }).listen(ports[v], "127.0.0.1", r));
}
const state = { stats: { prs: {}, usage: {} }, ...town(["alpha", "beta", "gamma"].map((p, i) => house(p, [{ ...lead({ id: `s${i}`, name: `lead-${i}` }), cwd: `/work/${p}` }]))) };
const body = `retry: 50\nevent: state\ndata: ${JSON.stringify(state)}\n\n`;
const order = sample % 2 ? ["branch", "main", "branch", "main"] : ["main", "branch", "main", "branch"];
for (const [i, v] of order.entries()) {
  const t0 = performance.now();
  const since = () => Math.round(performance.now() - t0);
  const browser = await chromium.launch({ args: ["--use-angle=metal"] });
  const launched = since();
  const page = await browser.newPage();
  const opened = since();
  let asked = -1, answered = -1;
  await page.route("**/stream", async (r) => {
    if (asked < 0) asked = since();
    await r.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "cache-control": "no-cache" }, body }).catch(() => {});
    if (answered < 0) answered = since();
  });
  await page.addInitScript(() => {
    const w = window as any;
    w.__tasks = [];
    w.__gl = { contextMs: 0, otherMs: 0, early: [] };
    const wrap = (o: any, k: string, sum: string) => {
      const f = o[k];
      o[k] = function (...a: unknown[]) {
        const t = performance.now();
        const r = f.apply(this, a);
        const ms = performance.now() - t;
        w.__gl[sum] += ms;
        // Every call before the first row, and any slow one after it: name, context kind, start, length (ms), and whether it came before the row.
        if ((w.__row === undefined || ms > 50) && w.__gl.early.length < 14) w.__gl.early.push([k, typeof a[0] === "string" ? a[0] : "", Math.round(t), Number(ms.toFixed(1)), w.__row === undefined]);
        return r;
      };
    };
    wrap(HTMLCanvasElement.prototype, "getContext", "contextMs");
    for (const k of ["getExtension", "getParameter", "getShaderPrecisionFormat", "compileShader", "linkProgram", "getProgramParameter", "getProgramInfoLog", "checkFramebufferStatus", "readPixels"]) wrap(WebGL2RenderingContext.prototype, k, "otherMs");
    new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__tasks.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: "longtask", buffered: true });
    new MutationObserver(() => {
      if (w.__row === undefined && document.querySelector("ul.town-list button")) w.__row = Math.round(performance.now());
    }).observe(document, { childList: true, subtree: true });
  });
  const goAt = since();
  await page.goto(`http://127.0.0.1:${ports[v]}/`);
  const loaded = since();
  await page.locator("ul.town-list button").first().waitFor({ state: "attached", timeout: 60_000 });
  const row = since();
  await page.waitForTimeout(2_000);
  const inPage = await page.evaluate(() => {
    const w = window as any;
    const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const slowest = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).map((r) => [r.name.split("/").pop(), Math.round(r.startTime), Math.round(r.duration)]).sort((a, b) => (b[2] as number) - (a[2] as number)).slice(0, 3);
    return { responseEnd: Math.round(n.responseEnd), load: Math.round(n.loadEventEnd), row: w.__row, gl: { early: w.__gl.early, contextMs: Math.round(w.__gl.contextMs), otherMs: Math.round(w.__gl.otherMs) }, longTasks: w.__tasks.slice(0, 8), slowest };
  });
  console.log(`RESULT sample=${sample} load=${i + 1}${i === 0 ? " COLD" : ""} build=${v} launch=${launched} newPage=${opened - launched} goto=${loaded - goAt} rowAfterGoto=${row - loaded} streamAsked=${asked - goAt} streamAnswered=${answered - goAt} rowAfterStart=${row - goAt} inPage=${JSON.stringify(inPage)}`);
  await browser.close();
}
process.exit(0);
