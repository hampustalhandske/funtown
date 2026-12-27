import { closeSync, constants, fstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** The text of the file at `path`, or undefined when it does not exist; any other read error is thrown. */
export function readIfExists(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}

/** Whether the file at `path` ends in a line end, so that a line added to it starts a new one; true for an empty file and for none. */
export function endsInLineEnd(path: string): boolean {
  let fd: number;
  try {
    fd = openSync(path, constants.O_RDONLY);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return true;
    throw err;
  }
  try {
    const { size } = fstatSync(fd);
    const last = Buffer.alloc(1);
    return size === 0 || (readSync(fd, last, 0, 1, size - 1) === 1 && last.toString() === "\n");
  } finally {
    closeSync(fd);
  }
}

/** The largest file `readSmallFile` takes, in bytes: 64 KB. */
const SMALL = 65_536;

/**
 * The text and the modification time (whole ms) of the file at `path`, both from one open of it. Throws when it is a link,
 * not a regular file or over 64 KB, each with a message that is the same however often it is read; other errors are thrown
 * as they come. A folder on the way to it may be a link.
 */
export function readSmallFile(path: string): { text: string; at: number } {
  let fd: number;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ELOOP") throw new Error("the file is a link", { cause: err });
    throw err;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new Error("not a regular file");
    // One byte over the limit is enough to know that the file is too big, also when it grows while it is read.
    const buffer = Buffer.alloc(SMALL + 1);
    let size = 0;
    for (let n = -1; n !== 0 && size < buffer.length; size += n) n = readSync(fd, buffer, size, buffer.length - size, null);
    if (size > SMALL) throw new Error("the file is over 64 KB");
    return { text: buffer.toString("utf8", 0, size), at: Math.floor(stat.mtimeMs) };
  } finally {
    closeSync(fd);
  }
}

/**
 * Writes `text` as the file at `path`, making its folder if needed; the file is replaced
 * whole, through a temporary file beside it, so a failed write leaves the old file.
 */
export function writeAtomic(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(temp, text);
    renameSync(temp, path);
  } catch (err) {
    rmSync(temp, { force: true });
    throw err;
  }
}
