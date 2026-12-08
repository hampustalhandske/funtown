import type { IncomingMessage, ServerResponse } from "node:http";
import { startBackground, stopBackground } from "./agents.ts";
import type { LogError } from "./errors.ts";
import { readRecipes } from "./recipes.ts";
import { MODELS, type Lead, type Model } from "./types.ts";

const MAX_PROMPT = 16 * 1024;
const MAX_RECIPE = 60;
const text = { "content-type": "text/plain; charset=utf-8" };

/** What the routes take from the server: the page's body readers, the start folders, the town, the logger and the `claude` settings. */
export interface StartRoutesDeps {
  /** True when `given` is the page's token. */
  tokenOk: (given: unknown) => boolean;
  /** The recipes file's path; none means no recipes. */
  recipes: string | undefined;
  /** The JSON object body of a POST from the page, or null once it has answered 403, 400 or 413. */
  pageBody: (req: IncomingMessage, res: ServerResponse) => Promise<Record<string, unknown> | null>;
  /** The string `field` of a POST body from the page, or null once it has answered 403, 400 or 413. */
  pageField: (req: IncomingMessage, res: ServerResponse, field: string) => Promise<string | null>;
  /** The folders where a session or a run may start. */
  startCwds: () => string[];
  town: {
    lead: (sessionId: string) => Lead | undefined;
    cwds: () => ReadonlyMap<string, string>;
    /** Remembers what a start with a recipe said, for the lead that gets this short id. */
    noteStart: (shortId: string, started: NonNullable<Lead["started"]>) => void;
  };
  logError: LogError;
  /** The `claude` command. */
  claude: string;
  /** The status line command a started lead runs, split into words. */
  statusLine: string[];
  /** How long `claude --bg` may take, in ms. */
  startMs: number;
}

/**
 * The routes that start and stop sessions: `POST /sessions` starts a lead in a start folder,
 * `POST /sessions/stop` closes a background lead and `POST /runs` starts a run (or, with `where: "house"`, a lead)
 * with a prompt, the models it names and the recipe it came from; `GET /recipes` (page token alone) gives the recipes file's recipes.
 * Gives a handler that answers a request for one of them and returns true, or returns false
 * for any other, leaving it unanswered.
 */
export function createStartRoutes(deps: StartRoutesDeps) {
  const { tokenOk, recipes, pageBody, pageField, startCwds, town, logError, claude, statusLine, startMs } = deps;

  return async (req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> => {
    if (req.method === "GET" && path === "/recipes") {
      if (!tokenOk(req.headers["x-funtown-token"])) res.writeHead(403).end();
      else res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(recipes ? readRecipes(recipes) : { recipes: [] }));
      return true;
    }

    if (req.method !== "POST") return false;

    if (path === "/sessions") {
      const cwd = await pageField(req, res, "cwd");
      if (cwd === null) return true;
      if (!startCwds().includes(cwd)) {
        res.writeHead(404).end();
        return true;
      }
      try {
        const id = await startBackground(claude, cwd, { statusLine }, startMs);
        res.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ id }));
      } catch (err) {
        logError("start session", err, cwd);
        res.writeHead(500, text).end(`Couldn't start a session: ${(err as Error).message}`);
      }
      return true;
    }

    if (path === "/sessions/stop") {
      const leadId = await pageField(req, res, "lead");
      if (leadId === null) return true;
      const lead = town.lead(leadId);
      if (!lead) {
        res.writeHead(404).end();
        return true;
      }
      if (lead.shortId === null) {
        res.writeHead(409, text).end("Funtown can only close a background session.");
        return true;
      }
      try {
        await stopBackground(claude, lead.shortId);
        res.writeHead(204).end();
      } catch (err) {
        logError("stop session", err, town.cwds().get(lead.id));
        res.writeHead(500, text).end(`Couldn't close the session: ${(err as Error).message}`);
      }
      return true;
    }

    if (path === "/runs") {
      const body = await pageBody(req, res);
      if (body === null) return true;
      const { cwd, prompt, where = "run", model, agentsModel, recipe } = body;
      const modelOk = (m: unknown) => m === undefined || (MODELS as readonly unknown[]).includes(m);
      if (
        typeof cwd !== "string" || typeof prompt !== "string" ||
        (where !== "house" && where !== "run") || !modelOk(model) || !modelOk(agentsModel) ||
        (recipe !== undefined && (typeof recipe !== "string" || recipe.length < 1 || recipe.length > MAX_RECIPE))
      ) {
        res.writeHead(400).end();
        return true;
      }
      let problem: string | undefined;
      if (prompt.trim() === "") problem = "The prompt is empty.";
      else if (Buffer.byteLength(prompt) > MAX_PROMPT) problem = "The prompt is over 16 KB.";
      else if (prompt.startsWith("-")) problem = "The prompt can't start with -.";
      if (problem) {
        res.writeHead(400, text).end(problem);
        return true;
      }
      if (!startCwds().includes(cwd)) {
        res.writeHead(404).end();
        return true;
      }
      try {
        const models = { model: model as Model | undefined, agentsModel: agentsModel as Model | undefined };
        const id = await startBackground(claude, cwd, where === "house" ? { statusLine, prompt } : { prompt }, startMs, models);
        if (recipe !== undefined) town.noteStart(id, { recipe, ...(models.model && { model: models.model }), ...(models.agentsModel && { agentsModel: models.agentsModel }) });
        res.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ id }));
      } catch (err) {
        logError("start run", err, cwd);
        res.writeHead(500, text).end(`Couldn't start a run: ${(err as Error).message}`);
      }
      return true;
    }

    return false;
  };
}
