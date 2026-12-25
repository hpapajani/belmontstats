# Test Infrastructure Documentation

## Overview
Varsity Sports App implements a multi-tiered test infrastructure designed for Release 1.3 alpha / Release 1.0. The test suite guarantees opaque-box, requirement-driven verification across user-facing behaviors, interface contracts, administrative workflows, and data pipelines.

## Test Runners & Frameworks

### 1. Vitest E2E & Contract Test Runner (Primary Automated Runner)
- **Framework**: Vitest 4.1.11 with Node environment and ESM module resolution.
- **Config**: `tests/e2e/vitest.config.ts` (aliased to `@/`, pointing to `.env.test`).
- **Command**:
  ```bash
  npm test -- --config tests/e2e/vitest.config.ts
  ```
- **Scope**:
  - Full Tier 1 Feature Coverage (15 features, >=5 tests each).
  - Full Tier 2 Boundary & Corner Cases (6 focus areas, >=5 tests each).
  - Full Tier 3 Cross-Feature Combinations.
  - Full Tier 4 Real-World Workflows (Fan flow and Admin flow).
- **Execution Strategy**:
  - `fileParallelism: false` prevents cross-test database collision.
  - `beforeEach(resetDb)` guarantees TEST-014 fresh database per test.

### 2. Vitest Unit, Integration & Contract Suite
- **Config**: `vitest.config.ts`
- **Command**:
  ```bash
  npm test
  ```
- **Scope**: `tests/unit/**/*.test.ts`, `tests/integration/**/*.test.ts`, `tests/contract/**/*.test.ts`.

### 3. Playwright Browser E2E Runner
- **Framework**: Playwright 1.63.0.
- **Config**: `playwright.config.ts`
- **Command**:
  ```bash
  npm run test:e2e
  ```
- **Scope**: Browser-level UI interactions, focus management, viewport overflow assertions.

## Database Isolation & Environment Setup
1. **Isolated Test Schema**: All automated test runs read `.env.test`, directing `DATABASE_URL` to an isolated PostgreSQL search path or test database instance.
2. **Deterministic Reset**: `resetDb()` in `tests/helpers/db.ts` truncates tables in foreign-key safe order before each test run.
3. **Session Authentication**: Admin routes and actions verify HMAC-signed session cookies constructed via `buildSessionCookieValue()`.

## Tiered Test Methodology

### Tier 1: Feature Coverage (>=5 Tests per Feature)
Covers all 15 core Release 1.3 alpha / 1.0 features:
1. **Brand Logo**: Mascot logo rendering, file dimensions, presence across components, layout styling, priority loading.
2. **Marauder Theme Toggle**: Light/dark mode switching, localStorage persistence, document class toggling, icon swap (Sun/Moon), aria-label updates.
3. **Dark Mode WCAG AA Red Loss Badge**: WCAG AA 4.5:1 contrast compliance in light (`#b91c1c` on `#fef2f2`) and dark mode (`#f87171` on `#450a0a`), correct `L` letter output for losses, tie styling, and win styling.
4. **Admin Header Nav to `/`**: Admin header logo links to home page `/`, accessibility aria-labels, presence across admin layouts, correct route redirection.
5. **Sports Photo Headers**: Header image selection for Boys Soccer, Girls Soccer, Boys Track, Girls Track, and fallback placeholder for sports without custom headers.
6. **`/about` Page**: Page presence, authentic non-AI text audit, student stats crew section, data sync explanations, school history, Release 1.3 alpha badge.
7. **Lively Home Page**: Hero slideshow active links, recent results scoreboard strip, upcoming schedule preview, active sport season links, single search input.
8. **Documentation Version Renaming**: Documentation folders `docs/1.1`, `docs/1.2`, `docs/1.3-alpha`, package version `1.3.0-alpha`, UI release badge strings.
9. **2-Decimal Track Rounding**: Distance marks rounded to 2 decimal places (`toFixed(2)`), time formatting mm:ss.cc, stat value formatting, null/invalid inputs.
10. **Dual-Meet Win/Loss Score Recording**: Admin `teamScore` and `opponentScore` storage, win/loss outcome evaluation, game status updates, score persistence.
11. **Admin Event Scheduling**: Event creation with date, start time (`startTime`), custom event name (`eventName`), home/away flags, duplicate prevention.
12. **Database Connection Error Boundary**: 503 status code mapping, `ConnectionError` user-friendly message, socket error detection, recovery without leaking credentials.
13. **Schedule Scan Trigger**: `POST /api/admin/sync/maxpreps` triggers schedule sync, returns processed game count, handles error boundaries.
14. **`/admin/traffic` Metrics**: Privacy-safe `page_view` analytics tracking, distinguishing fan from stat crew page views, telemetry logging endpoint.
15. **Conversational AI Overview Search**: Google AI Overview layout, synthesized summaries, linked entity cards, suggested follow-up chips, multi-turn conversation support.

### Tier 2: Boundary & Corner Cases (>=5 Tests per Area)
1. **Empty/Null Inputs**: Whitespace-only query handling, missing request fields, empty string opponents, null scores, empty team rosters.
2. **0-0 Dual Meet Ties**: Explicit 0-0 scores resulting in Tie (`T`) badges, record incrementing ties count, formatTeamRecord displaying `W-L-T`.
3. **Missing Photo Fallbacks**: Non-existent sport folders falling back cleanly to `/images/team-banner-placeholder.svg`, broken asset handling.
4. **Database Disconnected States**: Network socket errors (`ECONNREFUSED`, `ETIMEDOUT`, Postgres `08006`, `57P01`) handled safely with user-facing messages.
5. **Long Event Names & Special Characters**: Unicode characters, 255+ character invitational titles, quotation marks, punctuation escaping.
6. **Extreme Search Queries**: Malformed search payloads, 1000+ character queries, SQL injection attempts, prompt injection strings.

### Tier 3: Cross-Feature Combinations
- **Dual Meet Updates Team Records & Box Scores**: Admin enters dual meet scores -> team season record recalculates -> box score displays final score and winner.
- **Admin Event Creation to Home Page Schedule**: Admin schedules meet with `eventName` and `startTime` -> appears immediately on public home page and team schedule.
- **Traffic Tracking Across Fan & Admin Actions**: Viewing pages and submitting scores updates telemetry without leaking visitor PII.

### Tier 4: Real-World Workloads
- **Full Student-Fan Flow**: User lands on home page -> executes AI search for athlete/team -> navigates to team schedule -> opens recorded box score with 2-decimal rounded marks.
- **Full Admin Flow**: Admin enters credentials -> schedules new multi-team invitational -> records dual meet scores -> verifies updated team record and sync status.
