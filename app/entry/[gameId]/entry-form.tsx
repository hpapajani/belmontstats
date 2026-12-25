"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { EntryPageAthlete } from "@/lib/db/entry-page-data";
import type { StatShape } from "@/config/school.config";
import { FLAT_SHAPE_FIELDS } from "./field-descriptors";
import { FlatAthleteFields } from "./flat-athlete-fields";
import { EventFields, emptyEvent, type EventEntry } from "./event-fields";

import { InvasionEntryForm } from "./invasion-entry-form";
import { DiamondEntryForm } from "./diamond-entry-form";
import { VolleyballEntryForm } from "./volleyball-entry-form";
import { TennisEntryForm } from "./tennis-entry-form";

export interface EntryFormProps {
  gameId: string;
  shape: StatShape;
  sport?: string;
  roster: EntryPageAthlete[];
  /** A signed-in admin needs no access code and is recorded as "Admin". */
  isAdmin?: boolean;
}

type FlatState = Record<string, Record<string, string>>; // athleteId -> fieldName -> raw value
type EventsState = Record<string, EventEntry[]>; // athleteId -> events

const EVENT_SHAPES = new Set<StatShape>(["trackAndField"]); // swimming/diving removed 2026-12-12 (audit T2.10)

const CARD = "rounded-2xl border border-gray-100 bg-white p-6 shadow-sm";
const LABEL = "flex flex-col gap-1 text-xs font-semibold text-gray-600";
const INPUT_LG =
  "min-h-12 rounded-lg border border-gray-200 bg-gray-50 px-4 text-lg outline-none focus:border-maroon";
const PRIMARY_BUTTON =
  "font-display min-h-12 rounded-lg bg-maroon px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light disabled:opacity-50";

export function EntryForm({ gameId, shape, sport = "soccer", roster, isAdmin = false }: EntryFormProps) {
  const [pin, setPin] = useState("");
  const [contributorName, setContributorName] = useState(isAdmin ? "Admin" : "");
  const [flatState, setFlatState] = useState<FlatState>({});
  const [eventsState, setEventsState] = useState<EventsState>(
    Object.fromEntries(roster.map((a) => [a.id, [emptyEvent()]])),
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{ gameStatus: string } | null>(null);
  const [unlocked, setUnlocked] = useState(isAdmin); // admin override: skip the code screen
  const [checkingPin, setCheckingPin] = useState(false);

  const isEventShape = EVENT_SHAPES.has(shape);
  const fields = FLAT_SHAPE_FIELDS[shape];

  async function handleCheckPin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCheckingPin(true);
    try {
      const response = await fetch(`/api/entry/${gameId}/verify-pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      setUnlocked(true);
      toast.success("Access code verified");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setError(msg);
      toast.error("Invalid access code", { description: msg });
    } finally {
      setCheckingPin(false);
    }
  }

  async function handleDirectSubmit(stats: { athleteId: string; statFields: unknown }[]) {
    setError(null);
    setSubmitting(true);
    try {
      const result = await submitWithRetry(gameId, {
        pin,
        contributorName,
        stats,
      });
      setSuccess({ gameStatus: result.gameStatus });
      toast.success(
        result.gameStatus === "corrected" || result.gameStatus === "stats_synced"
          ? "Correction submitted"
          : "Box score submitted",
        {
          description: `Recorded by ${contributorName.trim()}`,
        },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setError(msg);
      toast.error("Failed to submit stats", { description: msg });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const stats = buildStats(shape, isEventShape, roster, flatState, eventsState);
    if (stats.length === 0) {
      const msg = "Enter at least one statistic before submitting";
      setError(msg);
      toast.error(msg);
      return;
    }
    if (contributorName.trim().length === 0) {
      const msg = "Enter your name or initials";
      setError(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitWithRetry(gameId, {
        pin,
        contributorName,
        stats,
      });
      setSuccess({ gameStatus: result.gameStatus });
      toast.success(
        result.gameStatus === "corrected" || result.gameStatus === "stats_synced"
          ? "Correction submitted"
          : "Box score submitted",
        {
          description: `Recorded by ${contributorName.trim()}`,
        },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setError(msg);
      toast.error("Failed to submit stats", { description: msg });
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <p
        role="status"
        className={`${CARD} text-center font-semibold text-navy`}
      >
        {success.gameStatus === "corrected" || success.gameStatus === "stats_synced"
          ? "Correction saved."
          : "Box score saved."}{" "}
        Thank you!
      </p>
    );
  }

  if (!unlocked) {
    return (
      <form onSubmit={handleCheckPin} className={`${CARD} space-y-4`}>
        <label htmlFor="pin" className={LABEL}>
          Access code
          <input
            id="pin"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            required
            inputMode="numeric"
            className={`${INPUT_LG} font-mono tracking-widest`}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button type="submit" disabled={checkingPin} className={PRIMARY_BUTTON}>
          {checkingPin ? "Checking..." : "Continue"}
        </button>
      </form>
    );
  }

  // Redesigned Form Routings
  if (shape === "invasion") {
    return (
      <InvasionEntryForm
        gameId={gameId}
        sport={sport}
        roster={roster}
        pin={pin}
        contributorName={contributorName}
        onContributorNameChange={setContributorName}
        onSubmitStats={handleDirectSubmit}
        submitting={submitting}
        error={error}
      />
    );
  }

  if (shape === "diamond") {
    return (
      <DiamondEntryForm
        gameId={gameId}
        roster={roster}
        contributorName={contributorName}
        onContributorNameChange={setContributorName}
        onSubmitStats={handleDirectSubmit}
        submitting={submitting}
        error={error}
      />
    );
  }

  if (shape === "volleyball") {
    return (
      <VolleyballEntryForm
        gameId={gameId}
        roster={roster}
        contributorName={contributorName}
        onContributorNameChange={setContributorName}
        onSubmitStats={handleDirectSubmit}
        submitting={submitting}
        error={error}
      />
    );
  }

  if (shape === "tennis") {
    return (
      <TennisEntryForm
        gameId={gameId}
        roster={roster}
        contributorName={contributorName}
        onContributorNameChange={setContributorName}
        onSubmitStats={handleDirectSubmit}
        submitting={submitting}
        error={error}
      />
    );
  }

  // Fallback for Meet & Legacy Sports (trackAndField, rugby, crossCountry)
  // Desktop (lg:): the form fills the rest of the screen as a column. The name box and the
  // Submit button keep their size; the list of athletes in between scrolls by itself, so the
  // page never needs to scroll.
  return (
    <form onSubmit={handleSubmit} className="space-y-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-3 lg:space-y-0">
      <div className={`${CARD} space-y-4 lg:shrink-0 lg:p-4`}>
        <label htmlFor="contributorName" className={LABEL}>
          Your name or initials
          <input
            id="contributorName"
            value={contributorName}
            onChange={(e) => setContributorName(e.target.value)}
            required
            className={INPUT_LG}
          />
        </label>
      </div>

      {/* The athlete list. On desktop this is the one part that scrolls (overflow-y-auto). */}
      <div className="space-y-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {roster.map((a) => (
          <fieldset key={a.id} className={`${CARD} space-y-3`}>
            <legend className="font-display px-1 text-sm font-semibold tracking-wide text-navy uppercase">
              {a.jerseyNumber != null ? `#${a.jerseyNumber} ` : ""}
              {a.firstName} {a.lastName}
            </legend>
            {isEventShape ? (
              <EventFields
                shape={shape as "trackAndField"}
                events={eventsState[a.id] ?? []}
                onChange={(events) =>
                  setEventsState((s) => ({ ...s, [a.id]: events }))
                }
              />
            ) : (
              fields && (
                <FlatAthleteFields
                  fields={fields}
                  values={flatState[a.id] ?? {}}
                  onChange={(field, value) =>
                    setFlatState((s) => ({
                      ...s,
                      [a.id]: { ...s[a.id], [field]: value },
                    }))
                  }
                />
              )
            )}
          </fieldset>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button type="submit" disabled={submitting} className={`${PRIMARY_BUTTON} lg:shrink-0 lg:self-start`}>
        {submitting ? "Saving..." : "Submit"}
      </button>
    </form>
  );
}

function buildStats(
  shape: StatShape,
  isEventShape: boolean,
  roster: EntryPageAthlete[],
  flatState: FlatState,
  eventsState: EventsState,
): { athleteId: string; statFields: unknown }[] {
  if (isEventShape) {
    return roster.flatMap((a) => {
      const events = (eventsState[a.id] ?? []).filter(
        (ev) => ev.eventName.trim().length > 0,
      );
      if (events.length === 0) {
        return [];
      }
      return [
        {
          athleteId: a.id,
          statFields: {
            events: events.map((ev) => ({
              eventName: ev.eventName,
              resultType: ev.resultType,
              resultValue: Number(ev.resultValue),
              ...(ev.place ? { place: Number(ev.place) } : {}),
            })),
          },
        },
      ];
    });
  }

  return roster.flatMap((a) => {
    const values = flatState[a.id];
    if (!values) {
      return [];
    }
    const statFields: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(values)) {
      if (raw.trim().length === 0) {
        continue;
      }
      statFields[key] = Number.isNaN(Number(raw)) ? raw : Number(raw);
    }
    if (Object.keys(statFields).length === 0) {
      return [];
    }
    return [{ athleteId: a.id, statFields }];
  });
}

interface SubmitInput {
  pin: string;
  contributorName: string;
  stats: { athleteId: string; statFields: unknown }[];
}

interface SubmitResult {
  gameId: string;
  gameStatus: "stats_submitted" | "corrected" | "stats_synced";
  contributionId: string;
}

/** T038: on a transient TransactionAbortedError (409), retry the whole request once before surfacing an error. */
async function submitWithRetry(
  gameId: string,
  input: SubmitInput,
): Promise<SubmitResult> {
  const first = await postEntry(gameId, input);
  if (first.ok) {
    return first.body as SubmitResult;
  }
  if (first.status === 409) {
    const retry = await postEntry(gameId, input);
    if (retry.ok) {
      return retry.body as SubmitResult;
    }
    throw new Error(
      (retry.body as { message?: string }).message ?? "Something went wrong",
    );
  }
  throw new Error(
    (first.body as { message?: string }).message ?? "Something went wrong",
  );
}

async function postEntry(
  gameId: string,
  input: SubmitInput,
): Promise<{ ok: boolean; status: number; body: unknown }> {
  const response = await fetch(`/api/entry/${gameId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return {
    ok: response.ok,
    status: response.status,
    body: await response.json(),
  };
}
