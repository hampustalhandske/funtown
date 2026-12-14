import { useState } from "react";
import { post } from "./post.ts";

/**
 * A button's jump to lead `lead`'s terminal: `go` asks for it (`POST /jump`), `pending` is true while the request is out, and `error` says
 * why the last one failed (null while none did). The panel's "Go to terminal" and the card's terminal line both use it.
 */
export function useJump(lead: string): { error: string | null; pending: boolean; go: () => Promise<void> } {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function go() {
    setError(null);
    setPending(true);
    setError((await post("/jump", { lead }, [204], "Jump"))?.message ?? null);
    setPending(false);
  }
  return { error, pending, go };
}
