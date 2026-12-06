// Draws the menu bar icon's images: `node app/draw-icons.ts [contact-sheet.png]`. Run by hand whenever a shape changes,
// never in `npm test`. It writes `castle-<state>Template.png` and `castle-<state>Template@2x.png` into this folder, black
// on transparent (macOS recolours a template image for a light or a dark menu bar), by rendering each shape as SVG in
// Playwright's headless Chromium. Given a path, it also writes a contact sheet there for looking at the result: each
// image on a light and a dark strip, enlarged. The sheet is not part of the app.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The castle, with its two towers and its door cut out. 16 by 16 points. */
const CASTLE = "M1 15V3.5H2.3V5H3.7V3.5H5V8H11V3.5H12.3V5H13.7V3.5H15V15ZM6.6 15V12A1.4 1.4 0 0 1 9.4 12V15Z";

/** The castle's solid shape, with `opacity` for a greyed one. */
const castle = (opacity: number) => `<path fill-rule="evenodd" fill="#000" opacity="${opacity}" d="${CASTLE}"/>`;

/** A regular octagon with flat top and bottom, centred on (x, y), `across` points from flat side to flat side, as a path. */
function octagon(x: number, y: number, across: number): string {
  const radius = across / 2 / Math.cos(Math.PI / 8);
  const corners = Array.from({ length: 8 }, (_, i) => {
    const angle = Math.PI / 8 + (i * Math.PI) / 4;
    return `${(x + radius * Math.cos(angle)).toFixed(2)} ${(y + radius * Math.sin(angle)).toFixed(2)}`;
  });
  return `M${corners.join("L")}Z`;
}

/** Each state's shapes (an SVG fragment) and its width in points; the height is always 16. */
const STATES = {
  calm: { width: 16, shapes: castle(1) },
  ask: {
    width: 24,
    // a flag on a pole: an outlined half and a solid half
    shapes: `${castle(1)}<path d="M17.2 1V15.5" stroke="#000" stroke-width="1.1"/>
      <rect x="17.7" y="1.7" width="2.6" height="4.6" fill="none" stroke="#000" stroke-width="1"/>
      <rect x="20.3" y="1.2" width="3.2" height="5.6" fill="#000"/>`,
  },
  stuck: {
    width: 24,
    // a stop sign: an octagon with a bar across it that is cut out, so the menu bar shows through
    shapes: `${castle(1)}<path fill-rule="evenodd" fill="#000" d="${octagon(20, 8.2, 7.6)}M17.2 7.2H22.8V9.2H17.2Z"/>`,
  },
  burning: {
    width: 24,
    shapes: `${castle(1)}<path fill="#000" d="M19.5 15.5C17 15.5 16.2 13 17.3 10.8C17.8 12 18.7 12 18.6 10.3C18.4 8.2 19.3 5.6 20.9 3.6C20.8 6.3 23.4 8.2 23.4 11.8C23.4 14 21.9 15.5 19.5 15.5Z"/>`,
  },
  fog: {
    width: 16,
    // the castle greyed to 38%, over two wavy lines
    shapes: `${castle(0.38)}<path d="M0.5 11.2q1.9-1.3 3.8 0t3.8 0t3.8 0t3.6 0M0.5 14.4q1.9-1.3 3.8 0t3.8 0t3.8 0t3.6 0" fill="none" stroke="#000" stroke-width="1.2" stroke-linecap="round"/>`,
  },
};

const HERE = import.meta.dirname;
const browser = await chromium.launch();
try {
  for (const [state, { width, shapes }] of Object.entries(STATES)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="16" viewBox="0 0 ${width} 16">${shapes}</svg>`;
    for (const scale of [1, 2]) {
      const page = await browser.newPage({ viewport: { width, height: 16 }, deviceScaleFactor: scale });
      await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`);
      await page.screenshot({ path: join(HERE, `castle-${state}Template${scale === 2 ? "@2x" : ""}.png`), omitBackground: true });
      await page.close();
    }
  }

  const sheetPath = process.argv[2];
  if (sheetPath) {
    // each state's two files, both at 6 times the icon's size, the 1x one blocky and the @2x one finer
    const cell = ([state, { width }]: [string, { width: number }]) => {
      const data = (name: string) => `data:image/png;base64,${readFileSync(join(HERE, name)).toString("base64")}`;
      const one = data(`castle-${state}Template.png`);
      const two = data(`castle-${state}Template@2x.png`);
      return `<figure><div><img src="${one}" style="width:${width * 6}px"><img src="${two}" style="width:${width * 6}px"></div>
        <div class="real"><img src="${one}" style="width:${width}px"><img src="${two}" style="width:${width}px"></div><figcaption>${state}: 1x, @2x</figcaption></figure>`;
    };
    const cells = Object.entries(STATES).map(cell).join("");
    const page = await browser.newPage({ viewport: { width: 1500, height: 400 } });
    await page.setContent(`<style>
      body{margin:0;font:12px system-ui}
      .strip{display:flex;gap:24px;padding:24px}
      .light{background:#ececec;color:#222}
      .dark{background:#2b2b2b;color:#ddd}
      .dark img{filter:invert(1)}
      img{image-rendering:pixelated}
      figure{margin:0}
      figure>div{display:flex;gap:10px;align-items:flex-end}
      .real{margin-top:12px}
    </style><div class="strip light">${cells}</div><div class="strip dark">${cells}</div>`);
    await page.screenshot({ path: sheetPath, fullPage: true });
    console.log(sheetPath);
  }
} finally {
  await browser.close();
}
