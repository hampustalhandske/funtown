import { realpathSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ClaudeError, resumeBackground, startBackground, stopBackground } from "./agents.ts";
import type { LogError } from "./errors.ts";
import type { createKnownSteps } from "./known-step.ts";
import { MAX_LABEL } from "./plan.ts";
import { promptProblem, readRecipes } from "./recipes.ts";
import { houseOf, isInside } from "./projects.ts";
import type { HouseNow } from "./recommended.ts";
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

/** Whether `err` is a `claude` call stopped at its time limit, which may have started its session anyway. */
const timedOut = (err: unknown): boolean => err instanceof ClaudeError && err.timedOut;

/** Why a start failed, for the user: its reason, and after a time limit that the session may be there. */
function whyFailed(err: unknown): string {
  const reason = (err as Error).message;
  return timedOut(err) ? `${reason.replace(/([^.!?])$/, "$1.")} It may have started anyway: look for it in its house before you try again.` : reason;
}

/** What the routes take from the server: the page's body readers, the start folders, the town, the logger and the `claude` settings. */
export interface StartRoutesDeps {
  tokenOk: (given: unknown) => boolean;
  /** The recipes file's path; none means no recipes. */
  recipes: string | undefined;
  /** The starts log, which every 201 of `/runs` and `/sessions` adds a line to. */
  starts: StartsLog;
  /** The JSON object body of a POST from the page, or null once it has answered 403, 400 or 413. */
  pageBody: (req: IncomingMessage, res: ServerResponse) => Promise<Record<string, unknown> | null>;
  /** The string `field` of a POST body from the page, or null once it has answered 403, 400 or 413. */
  pageField: (req: IncomingMessage, res: ServerResponse, field: string) => Promise<string | null>;
  /** The house at a folder as it stands now: the plan and next step its phase file names, read fresh and from then on the State's too, and its last merged PR. */
  houseNow: (house: string) => HouseNow;
  /** The short ids of the sessions still at work. */
  working: () => ReadonlySet<string>;
  /** The starts of a recommended row on their way, and the recipes a start is judged by. */
  known: Pick<ReturnType<typeof createKnownSteps>, "isStarting" | "begin" | "recipesNow">;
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
 * Each 201 of `/sessions` and `/runs` adds one line to the starts log, with the body's `step` (400 when it breaks a rule);
 * a start of the recommended row while one is on its way in that house gets 409.
 * Gives a handler that answers a request for one of them and returns true, or returns false
 * for any other, leaving it unanswered.
 */
export function createStartRoutes(deps: StartRoutesDeps) {
  const { tokenOk, recipes, starts, houseNow, working, known, pageBody, pageField, startCwds, projects, town, logError, claude, statusLine, startMs, unlistedMs } = deps;
  // session id -> until when a continue of it is in flight (Infinity) or answered 201 and waiting to be listed
  const continuing = new Map<string, number>();

  /**
   * Starts a session for the request that came at `at` in the folder `cwd` (`as` and `models` as `startBackground` takes
   * them) and gives its short id, with its line in the starts log. What the line says of the house is read before `claude`
   * runs, since the new session may rewrite the phase file. A start of the recommended row shows as on its way until
   * `claude` has answered; one stopped at its time limit, or that `claude` hangs on past it, is kept as one that may have started.
   */
  const launch = async (at: number, cwd: string, step: Step | undefined, recipe: string | undefined, as: Parameters<typeof startBackground>[2], models: Pick<StartLine, "model" | "agentsModel">) => {
    const house = houseOf(cwd, projects());
    const now = houseNow(house);
    const soFar = { starting: known.isStarting(house), starts: starts.startsIn(house), working: working() };
    const facts = offered(at, now, now.next && known.recipesNow(), step, recipe, soFar);
    const line = { kind: "start" as const, at, cwd: house, row: step?.row, recipe, sent: step?.sent, blanks: step?.blanks, ...facts, ...models };
    let kept = false;
    const mayHaveStarted = () => {
      if (!kept) starts.mayHaveStarted(line);
      kept = true;
    };
    const end = step?.row === "recommended" ? known.begin(house, mayHaveStarted) : undefined;
    try {
      const shortId = await startBackground(claude, cwd, as, startMs, models);
      starts.append({ ...line, shortId });
      return shortId;
    } catch (err) {
      if (timedOut(err)) mayHaveStarted();
      throw err;
    } finally {
      end?.();
    }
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
      try {
        const id = await launch(at, cwd, step, undefined, { statusLine }, models);
        res.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ id }));
      } catch (err) {
        logError("start session", err, cwd);
        res.writeHead(500, text).end(`Couldn't start a session: ${whyFailed(err)}`);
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
        if (timedOut(err)) continuing.set(session, Date.now() + unlistedMs);
        else continuing.delete(session);
        logError("continue", err, cwd);
        res.writeHead(500, text).end(`Couldn't continue the session: ${whyFailed(err)}`);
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
      if (
        step === null || typeof cwd !== "string" || typeof prompt !== "string" ||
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
      if (step?.row === "recommended" && known.isStarting(houseOf(cwd, projects()))) {
        res.writeHead(409, text).end("This step is already starting.");
        return true;
      }
      try {
        const id = await launch(at, cwd, step, recipe, where === "house" ? { statusLine, prompt } : { prompt }, models);
        if (recipe !== undefined) town.noteStart(id, { recipe, ...(models.model && { model: models.model }), ...(models.agentsModel && { agentsModel: models.agentsModel }) });
        res.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ id }));
      } catch (err) {
        logError("start run", err, cwd);
        res.writeHead(500, text).end(`Couldn't start a run: ${whyFailed(err)}`);
      }
      return true;
    }

    return false;
  };
}
