export * from "./season";
export * from "./team";
export * from "./athlete";
export * from "./roster-entry";
export * from "./game";
export * from "./contribution-record";
export * from "./rate-limit-bucket";
export * from "./stats/invasion";
export * from "./stats/volleyball";
export * from "./stats/diamond";
export * from "./stats/cross-country";
export * from "./stats/track-field";
export * from "./stats/tennis";
export * from "./stats/rugby";
export * from "./stats/basketball";
export * from "./game-event";
export * from "./sync-status";
export * from "./sync-run";
export * from "./pending-result";
export * from "./search-cache";
// game_stat_golf/game_stat_wrestling (schema/stats/golf.ts,
// schema/stats/wrestling.ts) stay exported here even though golf and
// wrestling are retired (FR-039, FR-005) and their rows hard-deleted
// (Migration 3) — data-model.md's Migrations section authorizes exactly
// 3 migrations, none of which is a DROP TABLE. Removing these exports
// would make `drizzle-kit push` (schema-diff-based, not migration-file-
// based, in this project) see two now-unlisted tables and try to drop
// them — an unauthorized 4th migration. They stay in the schema graph,
// empty and orphaned, but no application code imports either table
// anymore (StatShape no longer has "golf"/"wrestling").
export * from "./stats/golf";
export * from "./stats/wrestling";
export * from "./page-view";
export * from "./search-fallthrough-log";
export * from "./athlete-nickname";
export * from "./hero-slide";
export * from "./site-page";
