import { chromium, type FullConfig } from "@playwright/test";
import { untilDrawn, watchFrames } from "./frames.ts";
import { house, lead, stubStream, town } from "./stream.ts";

/**
 * Opens the town once before the first test, in a browser of its own with the tests' options, and waits until it has
 * drawn. On a new Mac (each CI run has one) the first WebGL start and shader compile freeze the page for 3.6 to 5 s, so
 * the first test could pass its 5 s limit before it saw the page. macOS seems to keep the compiled shaders: later
 * browsers on the same Mac start much faster. Fails the whole run when the town doesn't draw within 30 s.
 */
export default async function warmUp(config: FullConfig) {
  const { baseURL, launchOptions } = config.projects[0].use;
  const browser = await chromium.launch(launchOptions);
  try {
    const page = await browser.newPage();
    await watchFrames(page);
    await stubStream(page, town(["alpha", "beta", "gamma"].map((p, i) => house(p, [lead({ id: `s${i}`, name: `lead-${i}` })]))));
    await page.goto(`${baseURL}/`);
    await untilDrawn(page);
    // The compile is in the first frame, which no later frame can start before it ends.
    for (let i = 0; i < 3; i++) await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
  } finally {
    await browser.close();
  }
}
