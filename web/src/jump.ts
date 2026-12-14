import { useState } from "react";
import { funtownToken } from "./token.ts";

/**
 * Asks the server to bring lead `lead`'s terminal forward (`POST /jump`). Gives null once it did (204), else the words to
 * show: the server's own text, "Jump failed (status)." when it gave none, or "Couldn't reach Funtown.".
 */
async function jump(lead: string): Promise<string | null> {
  try {
    const reply = await fetch("/jump", {
      method: "POST",
      headers: { "content-type": "application/json", "x-funtown-token": funtownToken() },
      body: JSON.stringify({ lead }),
    });
    if (reply.status === 204) return null;
    return (await reply.text()) || `Jump failed (${reply.status}).`;
  } catch {
    return "Couldn't reach Funtown.";
  }
}

/**
 * A button's jump to lead `lead`'s terminal: `go` asks for it, `pending` is true while the request is out, and `error` says
 * why the last one failed (null while none did). The panel's "Go to terminal" and the card's terminal line both use it.
 */
export function useJump(lead: string): { error: string | null; pending: boolean; go: () => Promise<void> } {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function go() {
    setError(null);
    setPending(true);
    setError(await jump(lead));
    setPending(false);
  }
  return { error, pending, go };
}
