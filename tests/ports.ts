import { createServer } from "node:net";

/** A port nothing listens on now: listens on port 0, reads the port the system gave and closes again. */
export async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((done) => probe.listen(0, "127.0.0.1", done));
  const { port } = probe.address() as { port: number };
  await new Promise((done) => probe.close(done));
  return port;
}
