import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { CARRIED } from "../app/forge.config.js";

const APP = join(import.meta.dirname, "..", "app");

/** Each icon state, with its width in points: calm and fog are 16 by 16, a state with a mark is 24 by 16. */
const STATES = [
  { state: "calm", width: 16 },
  { state: "ask", width: 24 },
  { state: "stuck", width: 24 },
  { state: "burning", width: 24 },
  { state: "fog", width: 16 },
];

/** The PNG's signature, size and colour type, read from its header: the 8-byte signature, then the IHDR chunk. */
function pngHeader(file: string) {
  const bytes = readFileSync(file);
  return {
    signature: bytes.subarray(0, 8).toString("hex"),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colourType: bytes[25],
  };
}

describe.each(STATES)("the $state icon", ({ state, width }) => {
  test.each([
    { file: `castle-${state}Template.png`, scale: 1 },
    { file: `castle-${state}Template@2x.png`, scale: 2 },
  ])("$file is a PNG with an alpha channel, $scale x the icon's size, and is carried", ({ file, scale }) => {
    expect(existsSync(join(APP, file))).toBe(true);
    // PNG signature, and colour type 6: red, green, blue and alpha
    expect(pngHeader(join(APP, file))).toEqual({ signature: "89504e470d0a1a0a", width: width * scale, height: 16 * scale, colourType: 6 });
    // macOS recolours a template image only when its name ends in Template (or Template@2x)
    expect(file).toMatch(/Template(@2x)?\.png$/);
    expect(CARRIED).toContain(file);
  });
});
