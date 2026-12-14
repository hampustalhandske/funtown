import { funtownToken } from "./token.ts";

/** Why a request failed: the text to show, and the HTTP status (0 when the server was not reached). */
export type Failure = { message: string; status: number };

/**
 * POSTs JSON with the page token; gives null on one of the statuses `ok`, else the failure: the server's own text,
 * "<what> failed (status)." when it gave none, or "Couldn't reach Funtown.".
 */
export async function post(path: string, body: unknown, ok: number[], what = "Request"): Promise<Failure | null> {
  try {
    const reply = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-funtown-token": funtownToken() },
      body: JSON.stringify(body),
    });
    return ok.includes(reply.status) ? null : { message: (await reply.text()) || `${what} failed (${reply.status}).`, status: reply.status };
  } catch {
    return { message: "Couldn't reach Funtown.", status: 0 };
  }
}
