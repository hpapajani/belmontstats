import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game, pageView, season, team, type ViewType } from "@/schema";
import { schoolConfig } from "@/config/school.config";
import { addDaysIso, todayIso } from "@/lib/game/effective-status";

export interface RecordPageViewInput {
  path: string;
  viewType?: ViewType;
  userAgentHash?: string | null;
  teamId?: string | null;
  gameId?: string | null;
}

export interface TrafficSummary {
  totalViews: number;
  fanViews: number;
  crewViews: number;
  fanPercentage: number;
  crewPercentage: number;
  viewsPast24h: number;
  viewsPast7d: number;
  viewsPast30d: number;
  uniqueVisitors: number;
}

export interface VisitedTeamMetric {
  teamId: string;
  sport: string;
  gender: string;
  seasonLabel: string;
  viewCount: number;
  percentage: number;
}

export interface RecentViewItem {
  id: string;
  path: string;
  viewType: ViewType;
  timestamp: string;
  userAgentHash: string | null;
}

export interface GameGateProgress {
  gameId: string;
  opponent: string;
  sport: string;
  gender: string;
  date: string;
  uniqueFanViewers: number;
  totalViews: number;
  progressPct: number;
  metThreshold: boolean;
}

export interface LiveUpdateGateStatus {
  threshold: number;
  gamesTracked: number;
  gamesMeetingThreshold: number;
  maxUniqueViewers: number;
  averageUniqueViewers: number;
  gatePassed: boolean;
  gameBreakdown: GameGateProgress[];
}

let isInitialized = false;

/**
 * Ensures the `page_view` table and enum exist in Postgres if not created yet.
 * Safe and idempotent.
 */
export async function ensurePageViewTable(): Promise<void> {
  if (isInitialized) return;
  try {
    await db.execute(sql`
      DO $$ BEGIN
        CREATE TYPE view_type AS ENUM ('fan', 'crew');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
      CREATE TABLE IF NOT EXISTS page_view (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        path TEXT NOT NULL,
        view_type view_type NOT NULL DEFAULT 'fan',
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        user_agent_hash TEXT,
        team_id UUID,
        game_id UUID
      );
      CREATE INDEX IF NOT EXISTS idx_page_view_timestamp ON page_view (timestamp);
      CREATE INDEX IF NOT EXISTS idx_page_view_path ON page_view (path);
      CREATE INDEX IF NOT EXISTS idx_page_view_view_type ON page_view (view_type);
      CREATE INDEX IF NOT EXISTS idx_page_view_game_id ON page_view (game_id);
      CREATE INDEX IF NOT EXISTS idx_page_view_team_id ON page_view (team_id);
    `);
    isInitialized = true;
  } catch (error) {
    console.error("ensurePageViewTable error:", error);
  }
}

/**
 * Records an anonymous, privacy-safe page view.
 */
export async function recordPageView(
  input: RecordPageViewInput,
): Promise<{ id: string }> {
  await ensurePageViewTable();

  const isCrew =
    input.viewType === "crew" || input.path.startsWith("/entry");
  const viewType: ViewType = isCrew ? "crew" : "fan";

  // Derive teamId or gameId from path if not explicitly provided
  let teamId = input.teamId ?? null;
  let gameId = input.gameId ?? null;

  if (!teamId) {
    const teamMatch = input.path.match(
      /^\/team\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/,
    );
    if (teamMatch && teamMatch[1]) {
      teamId = teamMatch[1];
    }
  }

  if (!gameId) {
    const gameMatch = input.path.match(
      /^\/(?:box-score|entry)\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/,
    );
    if (gameMatch && gameMatch[1]) {
      gameId = gameMatch[1];
    }
  }

  const [row] = await db
    .insert(pageView)
    .values({
      path: input.path,
      viewType,
      userAgentHash: input.userAgentHash ?? null,
      teamId: teamId ?? null,
      gameId: gameId ?? null,
    })
    .returning({ id: pageView.id });

  return { id: row?.id ?? "" };
}

/**
 * Returns overall traffic summary metrics (fan vs crew, 24h, 7d, 30d).
 */
export async function getTrafficSummary(): Promise<TrafficSummary> {
  await ensurePageViewTable();

  const now = new Date();
  const past24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const past7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const past30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  // one scan with FILTER instead of seven round trips
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      fan: sql<number>`(count(*) filter (where ${pageView.viewType} = 'fan'))::int`,
      crew: sql<number>`(count(*) filter (where ${pageView.viewType} = 'crew'))::int`,
      p24h: sql<number>`(count(*) filter (where ${pageView.timestamp} >= ${past24h.toISOString()}::timestamptz))::int`,
      p7d: sql<number>`(count(*) filter (where ${pageView.timestamp} >= ${past7d.toISOString()}::timestamptz))::int`,
      p30d: sql<number>`(count(*) filter (where ${pageView.timestamp} >= ${past30d.toISOString()}::timestamptz))::int`,
      unique: sql<number>`count(DISTINCT ${pageView.userAgentHash})::int`,
    })
    .from(pageView);

  const totalViews = row?.total ?? 0;
  const fanViews = row?.fan ?? 0;
  const crewViews = row?.crew ?? 0;
  const viewsPast24h = row?.p24h ?? 0;
  const viewsPast7d = row?.p7d ?? 0;
  const viewsPast30d = row?.p30d ?? 0;
  const uniqueVisitors = row?.unique ?? 0;

  const fanPercentage = totalViews > 0 ? Math.round((fanViews / totalViews) * 100) : 0;
  const crewPercentage = totalViews > 0 ? Math.round((crewViews / totalViews) * 100) : 0;

  return {
    totalViews,
    fanViews,
    crewViews,
    fanPercentage,
    crewPercentage,
    viewsPast24h,
    viewsPast7d,
    viewsPast30d,
    uniqueVisitors,
  };
}

/**
 * Returns most visited teams with sport/gender and season details.
 */
export async function getMostVisitedTeams(
  limit = 10,
  /** When set, only fan visits from the last N days count (the admin page uses 30). */
  fanOnlySinceDays?: number,
): Promise<VisitedTeamMetric[]> {
  await ensurePageViewTable();
  const since = fanOnlySinceDays ? new Date(Date.now() - fanOnlySinceDays * 24 * 60 * 60 * 1000) : null;

  const results = await db
    .select({
      teamId: pageView.teamId,
      viewCount: sql<number>`count(*)::int`,
    })
    .from(pageView)
    .where(
      since
        ? and(sql`${pageView.teamId} IS NOT NULL`, eq(pageView.viewType, "fan"), sql`${pageView.timestamp} >= ${since.toISOString()}::timestamptz`)
        : sql`${pageView.teamId} IS NOT NULL`,
    )
    .groupBy(pageView.teamId)
    .orderBy(desc(sql`count(*)`))
    .limit(limit);

  if (results.length === 0) {
    return [];
  }

  const totalTeamViews = results.reduce((sum, r) => sum + r.viewCount, 0);

  const ids = results.map((r) => r.teamId).filter((id): id is string => !!id);
  const details = await db
    .select({
      id: team.id,
      sport: team.sport,
      gender: team.gender,
      seasonLabel: season.label,
    })
    .from(team)
    .innerJoin(season, eq(team.seasonId, season.id))
    .where(inArray(team.id, ids));
  const byId = new Map(details.map((d) => [d.id, d]));

  const teamMetrics: VisitedTeamMetric[] = [];
  for (const r of results) {
    if (!r.teamId) continue;
    const t = byId.get(r.teamId);
    teamMetrics.push({
      teamId: r.teamId,
      sport: t ? t.sport : "Unknown Sport",
      gender: t ? t.gender : "Unknown",
      seasonLabel: t ? t.seasonLabel : "Unknown Season",
      viewCount: r.viewCount,
      percentage:
        totalTeamViews > 0
          ? Math.round((r.viewCount / totalTeamViews) * 100)
          : 0,
    });
  }

  return teamMetrics;
}

/**
 * Returns recent page view events.
 */
export async function getRecentViews(limit = 25): Promise<RecentViewItem[]> {
  await ensurePageViewTable();

  const rows = await db
    .select({
      id: pageView.id,
      path: pageView.path,
      viewType: pageView.viewType,
      timestamp: pageView.timestamp,
      userAgentHash: pageView.userAgentHash,
    })
    .from(pageView)
    .orderBy(desc(pageView.timestamp))
    .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    path: r.path,
    viewType: r.viewType as ViewType,
    timestamp: r.timestamp.toISOString(),
    userAgentHash: r.userAgentHash,
  }));
}

/**
 * Evaluates progress toward the live in-game box score update gate:
 * "Revisit once 30+ unique non-crew viewers visit the box score within 24h
 * of every game, sustained across 3 consecutive weeks."
 */
export async function getLiveUpdateGateProgress(): Promise<LiveUpdateGateStatus> {
  await ensurePageViewTable();

  const THRESHOLD = 30;

  // Aggregate box score fan views per gameId
  const gameViewStats = await db
    .select({
      gameId: pageView.gameId,
      uniqueFanViewers: sql<number>`count(DISTINCT user_agent_hash)::int`,
      totalViews: sql<number>`count(*)::int`,
    })
    .from(pageView)
    .where(
      and(
        sql`${pageView.gameId} IS NOT NULL`,
        eq(pageView.viewType, "fan"),
        sql`${pageView.path} LIKE '/box-score/%'`,
      ),
    )
    .groupBy(pageView.gameId)
    .orderBy(desc(sql`count(DISTINCT user_agent_hash)`))
    .limit(20);

  const gameBreakdown: GameGateProgress[] = [];
  let maxUniqueViewers = 0;
  let totalUniqueAcrossGames = 0;
  let gamesMeetingThreshold = 0;

  const gameIds = gameViewStats.map((x) => x.gameId).filter((id): id is string => !!id);
  const gameRows =
    gameIds.length > 0
      ? await db
          .select({
            id: game.id,
            opponent: game.opponent,
            date: game.date,
            sport: team.sport,
            gender: team.gender,
          })
          .from(game)
          .innerJoin(team, eq(game.teamId, team.id))
          .where(inArray(game.id, gameIds))
      : [];
  const gameById = new Map(gameRows.map((r) => [r.id, r]));

  for (const stat of gameViewStats) {
    if (!stat.gameId) continue;
    const g = gameById.get(stat.gameId);
    const uniqueFans = stat.uniqueFanViewers;
    if (uniqueFans > maxUniqueViewers) {
      maxUniqueViewers = uniqueFans;
    }
    totalUniqueAcrossGames += uniqueFans;
    const met = uniqueFans >= THRESHOLD;
    if (met) {
      gamesMeetingThreshold++;
    }

    gameBreakdown.push({
      gameId: stat.gameId,
      opponent: g?.opponent ?? "Unknown",
      sport: g?.sport ?? "Unknown",
      gender: g?.gender ?? "Unknown",
      date: g?.date ?? "",
      uniqueFanViewers: uniqueFans,
      totalViews: stat.totalViews,
      progressPct: Math.min(100, Math.round((uniqueFans / THRESHOLD) * 100)),
      metThreshold: met,
    });
  }

  const gamesTracked = gameBreakdown.length;
  const averageUniqueViewers =
    gamesTracked > 0 ? Math.round(totalUniqueAcrossGames / gamesTracked) : 0;
  const gatePassed = gamesMeetingThreshold >= 5;

  return {
    threshold: THRESHOLD,
    gamesTracked,
    gamesMeetingThreshold,
    maxUniqueViewers,
    averageUniqueViewers,
    gatePassed,
    gameBreakdown,
  };
}


// ---------- Fan-first overview (admin Traffic page) ----------

export interface FanOverview {
  /** Fan page views in the last 30 days, and the 30 days before that (for "vs previous 30 days"). */
  fanViews30d: number;
  fanViewsPrev30d: number;
  /** Different visitors (anonymous hashes) among those fan views. */
  uniqueViewers30d: number;
  /** One entry per school day for the last 30 days, oldest first, zero-filled. */
  trend: { day: string; views: number }[];
}

export interface TopGame {
  gameId: string;
  sport: string;
  gender: string;
  opponent: string;
  date: string;
  views: number;
}

/**
 * Fan-only numbers for the headline and the trend line. Crew visits (people entering stats)
 * are excluded because they are not the audience. "Days" are school-time-zone days.
 */
export async function getFanOverview(now: Date = new Date()): Promise<FanOverview> {
  await ensurePageViewTable();
  const tz = schoolConfig.timeZone;
  const since60 = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
  const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [row] = await db
    .select({
      cur: sql<number>`(count(*) filter (where ${pageView.timestamp} >= ${since30.toISOString()}::timestamptz))::int`,
      prev: sql<number>`(count(*) filter (where ${pageView.timestamp} < ${since30.toISOString()}::timestamptz))::int`,
      unique: sql<number>`count(distinct ${pageView.userAgentHash}) filter (where ${pageView.timestamp} >= ${since30.toISOString()}::timestamptz)`,
    })
    .from(pageView)
    .where(and(eq(pageView.viewType, "fan"), sql`${pageView.timestamp} >= ${since60.toISOString()}::timestamptz`));

  const perDay = await db
    .select({
      day: sql<string>`to_char((${pageView.timestamp} at time zone ${tz})::date, 'YYYY-MM-DD')`,
      views: sql<number>`count(*)::int`,
    })
    .from(pageView)
    .where(and(eq(pageView.viewType, "fan"), sql`${pageView.timestamp} >= ${since30.toISOString()}::timestamptz`))
    .groupBy(sql`1`);
  const byDay = new Map(perDay.map((r) => [r.day, r.views]));
  const today = todayIso(now);
  const trend = Array.from({ length: 30 }, (_, i) => {
    const day = addDaysIso(today, i - 29);
    return { day, views: byDay.get(day) ?? 0 };
  });

  return {
    fanViews30d: row?.cur ?? 0,
    fanViewsPrev30d: row?.prev ?? 0,
    uniqueViewers30d: Number(row?.unique ?? 0),
    trend,
  };
}

/** Box scores with the most fan views in the last 7 days. */
export async function getTopGamesThisWeek(limit = 5, now: Date = new Date()): Promise<TopGame[]> {
  await ensurePageViewTable();
  const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({
      gameId: pageView.gameId,
      views: sql<number>`count(*)::int`,
    })
    .from(pageView)
    .where(and(eq(pageView.viewType, "fan"), sql`${pageView.gameId} IS NOT NULL`, sql`${pageView.timestamp} >= ${since.toISOString()}::timestamptz`))
    .groupBy(pageView.gameId)
    .orderBy(desc(sql`count(*)`))
    .limit(limit);
  const ids = rows.map((r) => r.gameId).filter((id): id is string => !!id);
  if (ids.length === 0) return [];
  const details = await db
    .select({ id: game.id, opponent: game.opponent, date: game.date, sport: team.sport, gender: team.gender })
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(inArray(game.id, ids));
  const byId = new Map(details.map((d) => [d.id, d]));
  return rows.flatMap((r) => {
    const d = r.gameId ? byId.get(r.gameId) : undefined;
    return d && r.gameId ? [{ gameId: r.gameId, sport: d.sport, gender: d.gender, opponent: d.opponent, date: d.date, views: r.views }] : [];
  });
}
