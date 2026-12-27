import { realpathSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ClaudeError, resumeBackground, startBackground, stopBackground } from "./agents.ts";
import type { LogError } from "./errors.ts";
import { MAX_LABEL, type Next, type Plan } from "./plan.ts";
import { promptProblem, readRecipes } from "./recipes.ts";
import { houseOf, isInside } from "./projects.ts";
import { offered, readStep, type StartLine, type StartsLog, type Step } from "./starts.ts";
import { MODELS, type EndedSession, type Lead, type Model } from "./types.ts";

const text = { "content-type": "text/plain; charset=utf-8" };

/** A Claude session id: a lowercase UUID. */
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The real path of the folder `cwd`, or undefined when it is no folder now. */
function realFolder(cwd: string): string | undefined {
  try {
    return statSync(cwd).isDirectory() ? realpathSync(cwd) : undefined;
  } catch {
    return undefined;
  }
}

/** True for a model field a start may carry: absent, or one of the `MODELS`. */
const modelOk = (m: unknown) => m === undefined || (MODELS as readonly unknown[]).includes(m);

/** What the routes take from the server: the page's body readers, the start folders, the town, the logger and the `claude` settings. */
export interface StartRoutesDeps {
  tokenOk: (given: unknown) => boolean;
  /** The recipes file's path; none means no recipes. */
  recipes: string | undefined;
  /** The starts log, which every 201 of `/runs` and `/sessions` adds a line to; none means none is kept. */
  starts: StartsLog | undefined;
  /** The JSON object body of a POST from the page, or null once it has answered 403, 400 or 413. */
  pageBody: (req: IncomingMessage, res: ServerResponse) => Promise<Record<string, unknown> | null>;
  /** The string `field` of a POST body from the page, or null once it has answered 403, 400 or 413. */
  pageField: (req: IncomingMessage, res: ServerResponse, field: string) => Promise<string | null>;
  /** The plan and next step the phase file in a house's folder names now. */
  phaseOf: (house: string) => { plan?: Plan; next?: Next };
  /** The folders where a session or a run may start. */
  startCwds: () => string[];
  /** The added projects' folders, real paths. */
  projects: () => readonly string[];
  town: {
    lead: (sessionId: string) => Lead | undefined;
    cwds: () => ReadonlyMap<string, string>;
    /** Remembers what a start with a recipe said, for the lead that gets this short id. */
    noteStart: (shortId: string, started: NonNullable<Lead["started"]>) => void;
    /** The ended terminal session with this id, or undefined. */
    endedSession: (sessionId: string) => Omit<EndedSession, "letter"> | undefined;
  };
  logError: LogError;
  claude: string;
  /** The status line command a started lead runs, split into words. */
  statusLine: string[];
  /** How long `claude --bg` may take, in ms. */
  startMs: number;
  /** How long a continued session may take to be listed, in ms. */
  unlistedMs: number;
}

/**
 * The routes that start and stop sessions: `POST /sessions` starts a lead in a start folder (on the `model` and `agentsModel` it names, as `/runs`),
 * `POST /sessions/stop` closes a background lead, `POST /runs` starts a run (or, with `where: "house"`, a lead)
 * with a prompt, the models it names and the recipe it came from, and `POST /sessions/continue` goes on with an ended
 * terminal session in the background under its own id; `GET /recipes` (page token alone) gives the recipes file's recipes.
 * Each 201 of `/sessions` and `/runs` adds one line to the starts log, with the body's `step` (400 when it breaks a rule).
 * Gives a handler that answers a request for one of them and returns true, or returns false
 * for any other, leaving it unanswered.
 */
export function createStartRoutes(deps: StartRoutesDeps) {
  const { tokenOk, recipes, starts, phaseOf, pageBody, pageField, startCwds, projects, town, logError, claude, statusLine, startMs, unlistedMs } = deps;
  // session id -> until when a continue of it is in flight (Infinity) or answered 201 and waiting to be listed
  const continuing = new Map<string, number>();

  /**
   * Reads what the line of a start requested at `at` in the folder `cwd` says, before `claude` runs (the new session may
   * rewrite the phase file), and gives what adds that line once `claude` has given the session's short id.
   */
  const startLine = (at: number, cwd: string, step: Step | undefined, sent: Pick<StartLine, "recipe" | "model" | "agentsModel">) => {
    if (!starts) return () => {};
    const house = houseOf(cwd, projects());
    const phase = phaseOf(house);
    const facts = offered(at, phase, phase.next && recipes ? readRecipes(recipes).recipes : [], step, sent.recipe);
    const { row, sent: how, blanks } = step ?? {};
    const { recipe, model, agentsModel } = sent;
    return (shortId: string) => starts.append({ kind: "start", at, cwd: house, shortId, row, recipe, sent: how, blanks, ...facts, model, agentsModel });
  };

  return async (req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> => {
    const at = Date.now();
    if (req.method === "GET" && path === "/recipes") {
      if (!tokenOk(req.headers["x-funtown-token"])) res.writeHead(403).end();
      else res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(recipes ? readRecipes(recipes) : { recipes: [] }));
      return true;
    }

    if (req.method !== "POST") return false;

    if (path === "/sessions") {
      const body = await pageBody(req, res);
      if (body === null) return true;
      const { cwd, model, agentsModel } = body;
      const step = readStep(body.step, path, body.recipe);
      if (typeof cwd !== "string" || !modelOk(model) || !modelOk(agentsModel) || step === null) {
        res.writeHead(400).end();
        return true;
      }
      if (!startCwds().includes(cwd)) {
        res.writeHead(404).end();
        return true;
      }
      const models = { model: model as Model | undefined, agentsModel: agentsModel as Model | undefined };
      const line = startLine(at, cwd, step, models);
      try {
        const id = await startBackground(claude, cwd, { statusLine }, startMs, models);
        line(id);
        res.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ id }));
      } catch (err) {
        logError("start session", err, cwd);
        res.writeHead(500, text).end(`Couldn't start a session: ${(err as Error).message}`);
      }
      return true;
    }

    if (path === "/sessions/continue") {
      const body = await pageBody(req, res);
      if (body === null) return true;
      const { session, message } = body;
      if (typeof session !== "string" || !SESSION_ID.test(session) || typeof message !== "string") {
        res.writeHead(400).end();
        return true;
      }
      const problem = promptProblem(message);
      if (problem) {
        res.writeHead(400, text).end(`The message ${problem}.`);
        return true;
      }
      const ended = town.endedSession(session);
      if (!ended) {
        res.writeHead(404).end();
        return true;
      }
      if ((continuing.get(session) ?? 0) > Date.now()) {
        res.writeHead(409, text).end("It is already continuing here.");
        return true;
      }
      const cwd = realFolder(ended.cwd);
      if (cwd === undefined) {
        res.writeHead(409, text).end(`Its folder is gone: ${ended.cwd}`);
        return true;
      }
      // The folder is read again now: one that has come to lie outside every added project is as unknown as a removed project's session.
      if (!projects().some((p) => isInside(cwd, p))) {
        res.writeHead(404).end();
        return true;
      }
      continuing.set(session, Infinity);
      let resumed: Awaited<ReturnType<typeof resumeBackground>>;
      try {
        resumed = await resumeBackground(claude, cwd, session, statusLine, message, startMs);
      } catch (err) {
        // A resume killed at its time limit may have started a session anyway: it stays continuing until it would be listed.
        const timedOut = err instanceof ClaudeError && err.timedOut;
        if (timedOut) continuing.set(session, Date.now() + unlistedMs);
        else continuing.delete(session);
        logError("continue", err, cwd);
        const reason = (err as Error).message;
        const words = timedOut ? `${reason.replace(/([^.!?])$/, "$1.")} It may have started anyway: look for it in its house before you try again.` : reason;
        res.writeHead(500, text).end(`Couldn't continue the session: ${words}`);
        return true;
      }
      const { id, note } = resumed;
      if (id === session.slice(0, 8)) {
        continuing.set(session, Date.now() + unlistedMs);
        res.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ id }));
        return true;
      }
      // Claude started a copy under a new id: the session is open elsewhere, or kept its own saved options.
      continuing.delete(session);
      try {
        await stopBackground(claude, id);
      } catch (err) {
        logError("continue", err, `the copy ${id} of ${session}`);
        res.writeHead(409, text).end(`The copy ${id} is still running: close it from its panel.`);
        return true;
      }
      const why = note?.includes("open in another Claude Code process")
        ? "The terminal is still open; exit it first."
        : `Claude started a copy instead: ${(note ?? "no reason given").replace(/([^.!?])$/, "$1.")}`;
      res.writeHead(409, text).end(`${why} The copy is stopped.`);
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
      const step = readStep(body.step, path, recipe);
      if (step === null || 
        typeof cwd !== "string" || typeof prompt !== "string" ||
        (where !== "house" && where !== "run") || !modelOk(model) || !modelOk(agentsModel) ||
        (recipe !== undefined && (typeof recipe !== "string" || recipe.length < 1 || recipe.length > MAX_LABEL))
      ) {
        res.writeHead(400).end();
        return true;
      }
      const problem = promptProblem(prompt);
      if (problem) {
        res.writeHead(400, text).end(`The prompt ${problem}.`);
        return true;
      }
      if (!startCwds().includes(cwd)) {
        res.writeHead(404).end();
        return true;
      }
      const models = { model: model as Model | undefined, agentsModel: agentsModel as Model | undefined };
      const line = startLine(at, cwd, step, { recipe, ...models });
      try {
        const id = await startBackground(claude, cwd, where === "house" ? { statusLine, prompt } : { prompt }, startMs, models);
        line(id);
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
