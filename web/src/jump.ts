import { funtownToken } from "./token.ts";

/**
 * Asks the server to bring lead `lead`'s terminal forward (`POST /jump`). Gives null once it did (204), else the words to
 * show: the server's own text, "Jump failed (status)." when it gave none, or "Couldn't reach Funtown.". The panel's
 * "Go to terminal" and the card's terminal line both call this.
 */
export async function jump(lead: string): Promise<string | null> {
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
