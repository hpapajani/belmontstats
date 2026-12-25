import { describe, expect, it } from "vitest";
import {
  AISearchUnavailableError,
  ConnectionError,
  EmptySubmissionError,
  InvalidAdminSecretError,
  InvalidPinError,
  RateLimitedError,
  RecordNotFoundError,
  RenderError,
  StatValidationError,
  TransactionAbortedError,
  isDatabaseConnectionError,
  toErrorResponse,
} from "@/lib/errors";

describe("toErrorResponse", () => {
  it.each([
    [new InvalidPinError(), 403, "This link is invalid or expired"],
    [
      new RateLimitedError(),
      429,
      "Too many attempts, try again in a few minutes",
    ],
    [
      new EmptySubmissionError(),
      400,
      "Enter at least one statistic before submitting",
    ],
    [
      new StatValidationError("goals", "Goals must be 0 or more"),
      400,
      "Goals must be 0 or more",
    ],
    [
      new TransactionAbortedError(),
      409,
      "Something went wrong saving — nothing was saved, please try again",
    ],
    [
      new ConnectionError(),
      503,
      "We're having trouble loading this right now — please try again shortly",
    ],
    [
      new RecordNotFoundError("Game"),
      404,
      "The requested item could not be found",
    ],
    [new InvalidAdminSecretError(), 401, "Incorrect password"],
    [new AISearchUnavailableError(), 502, "Search is temporarily unavailable"],
  ])(
    "maps %o to status %i with the contract's user message",
    (error, status, message) => {
      const { status: mappedStatus, body } = toErrorResponse(error);
      expect(mappedStatus).toBe(status);
      expect(body.message).toBe(message);
      expect(body.error).toBe(error.name);
    },
  );

  it("hides RenderError's message (button just disappears, no user-facing text)", () => {
    const { status, body } = toErrorResponse(new RenderError());
    expect(status).toBe(500);
    expect(body.message).toBe("");
  });

  it("never leaks an unknown error's internal message", () => {
    const { status, body } = toErrorResponse(
      new Error("stack trace with secrets"),
    );
    expect(status).toBe(500);
    expect(body.message).toBe("Something went wrong");
    expect(body.message).not.toContain("secrets");
  });

  it.each([
    ["ECONNREFUSED code", { code: "ECONNREFUSED", message: "connect ECONNREFUSED 127.0.0.1:5432" }],
    ["ETIMEDOUT code", { code: "ETIMEDOUT", message: "Connection timed out" }],
    ["Postgres 08000 code", { code: "08000", message: "connection_exception" }],
    ["Postgres 08001 code", { code: "08001", message: "unable to establish connection" }],
    ["Postgres 08006 code", { code: "08006", message: "connection_failure" }],
    ["Postgres 57P01 admin shutdown", { code: "57P01", message: "terminating connection due to administrator command" }],
    ["Supabase tenant inactive message", new Error("tenant inactive: project paused")],
    ["Connection terminated message", new Error("Connection terminated unexpectedly")],
  ])("maps Postgres connection error (%s) to 503 ConnectionError", (_, error) => {
    const { status, body } = toErrorResponse(error);
    expect(status).toBe(503);
    expect(body.error).toBe("ConnectionError");
    expect(body.message).toBe(
      "We're having trouble loading this right now — please try again shortly",
    );
  });
});

describe("isDatabaseConnectionError", () => {
  it("returns true for ConnectionError instances", () => {
    expect(isDatabaseConnectionError(new ConnectionError())).toBe(true);
  });

  it("returns true for network error codes", () => {
    expect(isDatabaseConnectionError({ code: "ECONNREFUSED" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "ETIMEDOUT" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "ENOTFOUND" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "ECONNRESET" })).toBe(true);
  });

  it("returns true for Postgres 08-class and 57P codes", () => {
    expect(isDatabaseConnectionError({ code: "08000" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "08001" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "08006" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "08P01" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "57P01" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "57P03" })).toBe(true);
  });

  it("returns true for tenant inactive and connection termination messages", () => {
    expect(
      isDatabaseConnectionError(new Error("Supabase tenant inactive")),
    ).toBe(true);
    expect(
      isDatabaseConnectionError(new Error("server closed the connection unexpectedly")),
    ).toBe(true);
    expect(
      isDatabaseConnectionError(new Error("Failed to connect to database")),
    ).toBe(true);
  });

  it("unwraps nested error causes", () => {
    const root = { code: "ECONNREFUSED", message: "connect ECONNREFUSED" };
    const wrapped = new Error("Query failed", { cause: root });
    expect(isDatabaseConnectionError(wrapped)).toBe(true);
  });

  it("returns false for non-connection errors", () => {
    expect(isDatabaseConnectionError(new Error("Invalid input data"))).toBe(false);
    expect(isDatabaseConnectionError(new RecordNotFoundError("User"))).toBe(false);
    expect(isDatabaseConnectionError({ code: "23505" })).toBe(false); // unique constraint
    expect(isDatabaseConnectionError(null)).toBe(false);
    expect(isDatabaseConnectionError(undefined)).toBe(false);
    expect(isDatabaseConnectionError("error string")).toBe(false);
  });
});
