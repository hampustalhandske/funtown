import { installHooksAndServe } from "./serve.ts";

/** What the Launch Agent runs: the hooks from this checkout, then the server. */
await installHooksAndServe();
