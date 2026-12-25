import {
  schoolConfig,
  resolveMaxPrepsUrl,
  type SportName,
} from "@/config/school.config";
import { acquireLock, recordSuccess, releaseLock } from "./sync-lock";
import { finishRun, startRun } from "./sync-log";
import { syncStatsForTeam } from "./stat-sync";
import { findCurrentTeamId } from "./sync";
import { athleticNetSource } from "./athleticnet-source";
import type { ExternalStatSource, SyncSource } from "./types";
import { SourceUnreachableError } from "@/lib/errors";

/** FR-048: fixed request-pacing delay between sequential per-team fetches. */
const REQUEST_DELAY_MS = 1500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const SOURCE_ADAPTERS: Record<SyncSource, ExternalStatSource> = {
  athleticnet: athleticNetSource,
};

/** Which sports this source covers, and which config field holds each team's URL. */
const SOURCE_SPORTS: Record<
  SyncSource,
  { sports: SportName[]; urlField: "athleticNetTeamUrl" }
> = {
  athleticnet: {
    sports: ["cross_country", "track", "outdoor_track"],
    urlField: "athleticNetTeamUrl",
  },
};

export interface RunSyncResult {
  resultsUpdated: number;
  syncedAt: string;
}

/**
 * T062/T063 (US8, FR-029/030/046, contracts/sync-status.md): the shared
 * lock-acquire → sync → lock-release flow both the manual trigger and
 * the weekly cron call — one code path, so a manual trigger racing the
 * cron is exactly the case the lock exists to serialize (contracts/
 * sync-status.md's own framing).
 */
export async function runSync(source: SyncSource): Promise<RunSyncResult> {
  await acquireLock(source); // throws SyncInProgressError (409) if already locked
  const runId = await startRun(source);

  try {
    const adapter = SOURCE_ADAPTERS[source];
    const { sports, urlField } = SOURCE_SPORTS[source];
    let resultsUpdated = 0;

    for (const offering of schoolConfig.sports) {
      if (!sports.includes(offering.sport)) {
        continue;
      }
      const teamSourceUrl = offering[urlField];
      if (!teamSourceUrl) {
        continue; // Phase 8 hasn't resolved this team's real URL yet
      }
      for (const gender of offering.genders) {
        const teamId = await findCurrentTeamId(offering.sport, gender);
        if (!teamId) {
          continue;
        }
        // The Athletic.net source is still
        // a KNOWN GAP — real markup parsing lands in Phase 8/9. Once it
        // does, a genuine parse failure should throw a distinguishable
        // error so this can map it to SourceParseError instead; for now
        // every failure here (network or the stub's own throw) maps to
        // SourceUnreachableError, the more common real-world case.
        let results;
        try {
          results = await adapter.fetchResults({
            sport: offering.sport,
            gender,
            teamSourceUrl,
          });
        } catch (error) {
          console.error(
            JSON.stringify({
              level: "ERROR",
              event: "sync_failure",
              source,
              sport: offering.sport,
              gender,
              message: error instanceof Error ? error.message : String(error),
              timestamp: new Date().toISOString(),
            }),
          );
          throw new SourceUnreachableError(source);
        }
        const summary = await syncStatsForTeam(
          teamId,
          offering.sport,
          results,
          {
            createGameIfMissing: !resolveMaxPrepsUrl(offering, gender),
          },
        );
        resultsUpdated += summary.attached;
        await sleep(REQUEST_DELAY_MS);
      }
    }

    await recordSuccess(source);
    await finishRun(runId, { status: "success", summary: `${resultsUpdated} results updated` });
    return { resultsUpdated, syncedAt: new Date().toISOString() };
  } catch (error) {
    // A failed run records its error so the Sync page can show it.
    await finishRun(runId, {
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  } finally {
    await releaseLock(source);
  }
}
