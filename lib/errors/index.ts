/**
 * DES-035: all errors flow through one family. Each subclass is a named
 * "appropriate conversion" (DES-015) carrying the HTTP status and the
 * user-safe message from its contract (contracts/*.md) — never the raw
 * internal `message`, which may contain details unsafe to show a visitor.
 */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly httpStatus: number,
    public readonly userMessage: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class InvalidPinError extends AppError {
  constructor() {
    super(
      "PIN did not match or has been revoked",
      403,
      "This link is invalid or expired",
    );
  }
}

/** FR-031/FR-047: the 4 auto-synced sports have no from-scratch entry — only a stats_synced game is ever editable. */
export class EntryNotEligibleError extends AppError {
  constructor() {
    super(
      "This game's status does not allow stat entry",
      403,
      "This game cannot be edited",
    );
  }
}

export class RateLimitedError extends AppError {
  constructor() {
    super(
      "Rate limit exceeded",
      429,
      "Too many attempts, try again in a few minutes",
    );
  }
}

export class EmptySubmissionError extends AppError {
  constructor() {
    super(
      "Submission contained no statistics",
      400,
      "Enter at least one statistic before submitting",
    );
  }
}

export class StatValidationError extends AppError {
  constructor(
    public readonly field: string,
    detail: string,
  ) {
    super(`Invalid value for stat field "${field}"`, 400, detail);
  }
}

export class TransactionAbortedError extends AppError {
  constructor() {
    super(
      "Database transaction aborted",
      409,
      "Something went wrong saving — nothing was saved, please try again",
    );
  }
}

export class ConnectionError extends AppError {
  constructor() {
    super(
      "Database connection failed",
      503,
      "We're having trouble loading this right now — please try again shortly",
    );
  }
}

export class RecordNotFoundError extends AppError {
  constructor(resource: string) {
    super(
      `${resource} not found`,
      404,
      "The requested item could not be found",
    );
  }
}

/** Share-card generation failed — the button hides itself, no user message shown. */
export class RenderError extends AppError {
  constructor() {
    super("Share-card render failed", 500, "");
  }
}

/** Live tracking: the crew's session cookie is missing or expired. The phone keeps its queue and asks for the code again (401). */
export class SessionExpiredError extends AppError {
  constructor() {
    super("Crew session missing or expired", 401, "Your session ended. Enter the access code again to send your plays.");
  }
}

export class InvalidAdminSecretError extends AppError {
  constructor() {
    super("Admin secret did not match", 401, "Incorrect password");
  }
}

export class AISearchUnavailableError extends AppError {
  constructor() {
    super(
      "AI search provider error or quota exhausted",
      502,
      "Search is temporarily unavailable",
    );
  }
}

export class EmptyNameError extends AppError {
  constructor() {
    super("Roster entry name was empty", 400, "Name required");
  }
}

export class InvalidGradeError extends AppError {
  constructor() {
    super("Grade must be 9-12", 400, "Grade must be 9-12");
  }
}

export class EmptyOpponentError extends AppError {
  constructor() {
    super("Opponent name was empty", 400, "Opponent name is required");
  }
}

export class DuplicateGameError extends AppError {
  constructor() {
    super(
      "A game already exists for this team, date, and opponent",
      409,
      "A game already exists for this team, date, and opponent",
    );
  }
}

export class CodeAlreadyIssuedError extends AppError {
  constructor() {
    super(
      "A crew code was already issued for this game",
      409,
      "A crew code was already issued for this game. Use Show code, or Replace code.",
    );
  }
}

export class InvalidClassYearError extends AppError {
  constructor(min: number, max: number) {
    super(
      `Class year must be between ${min} and ${max}`,
      400,
      `Enter a graduation year between ${min} and ${max}`,
    );
  }
}

/** Athlete merge: the request itself is wrong (same athlete twice, bad choice, unknown column...). */
export class InvalidMergeError extends AppError {
  constructor(detail: string) {
    super(`Invalid merge: ${detail}`, 400, detail);
  }
}

/** Athlete merge: both athletes have stats for the same game and no choice was given for it. */
export class MergeConflictsUnresolvedError extends AppError {
  constructor(count: number) {
    super(
      `${count} game conflict(s) have no resolution`,
      409,
      `Choose what to keep for ${count} ${count === 1 ? "game" : "games"} before merging`,
    );
  }
}

/** Undo is refused when it could overwrite later work (see undoMerge in lib/db/athlete-merge.ts). */
export class UndoBlockedError extends AppError {
  constructor(reason: string) {
    super(`Undo blocked: ${reason}`, 409, reason);
  }
}

/** A photo upload that is the wrong type or too large. */
export class InvalidImageError extends AppError {
  constructor(detail: string) {
    super(`Invalid image: ${detail}`, 400, detail);
  }
}

/** Admin-typed text (About page, alt text) that is empty or too long. The message names the field. */
export class InvalidContentError extends AppError {
  constructor(detail: string) {
    super(`Invalid content: ${detail}`, 400, detail);
  }
}

export class InvalidSportError extends AppError {
  constructor() {
    super(
      "Sport/gender combination not in schoolConfig",
      400,
      "That sport/gender combination isn't configured yet",
    );
  }
}

export class DuplicateTeamError extends AppError {
  constructor() {
    super(
      "A team for this sport/gender/season already exists",
      409,
      "This team already exists for that season",
    );
  }
}

export class SyncInProgressError extends AppError {
  constructor() {
    super(
      "A sync for this source is already running",
      409,
      "A sync for this source is already running — try again in a moment",
    );
  }
}

export class SourceUnreachableError extends AppError {
  constructor(sourceName: string) {
    super(
      `Could not reach ${sourceName}`,
      502,
      `Couldn't reach ${sourceName} — try again later`,
    );
  }
}

export class SourceParseError extends AppError {
  constructor(sourceName: string) {
    super(
      `${sourceName}'s page format could not be parsed`,
      502,
      `${sourceName}'s page format has changed and couldn't be read`,
    );
  }
}

/**
 * Detects whether an error is a database connection or network failure:
 * - Direct ConnectionError instances
 * - Node socket network errors (ECONNREFUSED, ETIMEDOUT, ENOTFOUND, ECONNRESET, EPIPE)
 * - Postgres Class 08 connection exception codes (08000, 08001, 08004, 08006, 08P01, etc.)
 * - Postgres Class 57P shutdown/cannot connect codes (57P01, 57P02, 57P03)
 * - Supabase/cloud tenant inactive and connection terminated messages
 */
export function isDatabaseConnectionError(error: unknown): boolean {
  if (error instanceof ConnectionError) {
    return true;
  }
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const err = error as Record<string, unknown>;
  const code = typeof err.code === "string" ? err.code : "";
  const name = typeof err.name === "string" ? err.name : "";
  const message = typeof err.message === "string" ? err.message : "";

  if (
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" ||
    code === "ENOTFOUND" ||
    code === "ECONNRESET" ||
    code === "EPIPE" ||
    code === "CONNECTION_CLOSED" ||
    code === "CONNECTION_ENDED" ||
    code === "08000" ||
    code === "08001" ||
    code === "08003" ||
    code === "08004" ||
    code === "08006" ||
    code === "08007" ||
    code === "08P01" ||
    code === "57P01" ||
    code === "57P02" ||
    code === "57P03" ||
    code.startsWith("08")
  ) {
    return true;
  }

  const lowerMsg = message.toLowerCase();
  const lowerName = name.toLowerCase();

  if (
    lowerMsg.includes("econnrefused") ||
    lowerMsg.includes("etimedout") ||
    lowerMsg.includes("enotfound") ||
    lowerMsg.includes("connection refused") ||
    lowerMsg.includes("failed to connect") ||
    lowerMsg.includes("connection terminated") ||
    lowerMsg.includes("connection closed") ||
    lowerMsg.includes("connection ended") ||
    lowerMsg.includes("server closed the connection") ||
    lowerMsg.includes("tenant inactive") ||
    lowerMsg.includes("tenant_inactive") ||
    lowerMsg.includes("cannot_connect_now") ||
    lowerMsg.includes("database connection") ||
    lowerName.includes("connectionerror")
  ) {
    return true;
  }

  if ("cause" in err && err.cause && err.cause !== error) {
    return isDatabaseConnectionError(err.cause);
  }

  return false;
}

/**
 * Maps any thrown error to an API-safe `{ status, body }` pair. Unknown
 * (non-AppError) errors never leak their message to the client (SEC-002/
 * least-surprise) — they're logged by the caller and surfaced as a generic
 * 500 instead, EXCEPT database connection failures which map to 503 ConnectionError.
 */
export function toErrorResponse(error: unknown): {
  status: number;
  body: { error: string; message: string };
} {
  if (isDatabaseConnectionError(error)) {
    const connErr = new ConnectionError();
    return {
      status: connErr.httpStatus,
      body: { error: connErr.name, message: connErr.userMessage },
    };
  }
  if (error instanceof AppError) {
    return {
      status: error.httpStatus,
      body: { error: error.name, message: error.userMessage },
    };
  }
  return {
    status: 500,
    body: { error: "InternalError", message: "Something went wrong" },
  };
}
