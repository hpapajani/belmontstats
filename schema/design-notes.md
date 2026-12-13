# Schema Design Notes: Per-Sport Stat Tables

Resolves T011/T0 (eng-review), the blocking prerequisite identified before
any per-sport stat table could be defined: sizing Belmont's actual
track/cross-country event types and, more generally, deciding how many
distinct stat tables the schema needs.

## Track & Field and Cross Country event sizing

Track & field and cross country don't have "goals" or "hits" — they have
**events**, each producing either a **time** (running events, cross
country) or a **distance/height** (field events), plus a **place**
(finish position). Rather than one column per possible event (dozens of
distinct events across boys/girls, indoor/outdoor), the table stores one
row per athlete-per-event-per-game, with the event identified by name and
the result stored in a shape appropriate to that event type. This is the
standard, industry-normal way high school track results are recorded
(MaxPreps and NFHS both model results this way) and avoids a wide,
mostly-null column set.

Belmont's competed event set (standard NFHS outdoor track & field, plus
cross country) used to constrain `event_name` and `result_type`:

- **Running (result = time)**: 100m, 200m, 400m, 800m, 1600m, 3200m,
  100m/110m Hurdles, 300m Hurdles, 4x100m Relay, 4x400m Relay, 4x800m Relay
- **Field (result = distance/height)**: Long Jump, Triple Jump, High Jump,
  Pole Vault, Shot Put, Discus, Javelin
- **Cross Country (result = time)**: the single 5K race — no sub-events

This list is a reasonable, standard-events default per spec.md's
Assumptions ("reasonable, industry-standard defaults apply where this
specification doesn't state an exact number/list"); the administrator can
extend `event_name` values without a schema change since it's a text
column, not an enum, precisely because meet-to-meet event lists vary.

## Indoor Track event sizing (T051, 002-full-season-data-rollout)

FR-002 splits the pre-002 unified `track_and_field` sport into two
independent sports: `"track"` (indoor, winter) and `"outdoor_track"`
(spring) — see data-model.md. Indoor track's competed event set differs
from outdoor's: some outdoor events require space indoor venues don't
have (full-length throws, some jumps), and indoor adds its own
short-track dash distances not run outdoors. This validates/labels what
the Athletic.net sync (`lib/scraper/stat-sync.ts`, `athleticnet-source.ts`)
produces — it drives no manual entry-form UI, since indoor/outdoor track
have no PIN-entry form at all (FR-027/028/031, both are auto-synced
sports).

- **Indoor Track, Running (result = time)**: 55m, 55m Hurdles, 300m,
  600m, 1000m, Mile, 2 Mile, 4x200m Relay, 4x400m Relay, 4x800m Relay
- **Indoor Track, Field (result = distance/height)**: Long Jump, Triple
  Jump, High Jump, Pole Vault, Shot Put — no Discus/Javelin (require
  outdoor throwing space)
- **Outdoor Track**: unchanged from the pre-split event list above
  (100m/200m/400m/800m/1600m/3200m, Hurdles, relays, jumps, Shot Put,
  Discus, Javelin)

Same `event_name`/`result_type` shape as outdoor (`game_stat_track_field`,
shared by both — see the consolidation table below); only the set of
valid names differs, and it's an administrator-extensible text column
for the same reason as outdoor's.

## Stat table consolidation (avoiding one table per sport)

`data-model.md`'s diagram shows "Per-Sport Stat (e.g. FieldHockeyStat,
TrackStat, ...)" as a category, not a literal mandate for 13 near-identical
tables. Sports whose recorded stats have an **identical shape** share one
table (DES-016 DRY: 3+ occurrences of the same shape get consolidated) —
this is still a rigid, typed-column design per research.md #4 (no EAV);
it just recognizes that "goals/assists/shots/saves" is the same shape
whether the sport is soccer, field hockey, lacrosse, or ice hockey.

| Table                     | Sports                                          | Columns                                                      |
| ------------------------- | ------------------------------------------------ | ------------------------------------------------------------ |
| `game_stat_invasion`      | soccer, field_hockey, lacrosse, ice_hockey       | goals, assists, shots, saves                                 |
| `game_stat_volleyball`    | volleyball                                       | kills, assists, digs, aces, blocks                           |
| `game_stat_diamond`       | baseball, softball                               | at_bats, hits, runs, rbis, walks, strikeouts                 |
| `game_stat_cross_country` | cross_country                                    | time_seconds, place                                          |
| `game_stat_track_field`   | track (indoor), outdoor_track                    | event_name, result_type (time/distance), result_value, place |
| `game_stat_rugby`         | rugby                                            | tries, conversions, penalty_goals                             |
| `game_stat_tennis`        | tennis                                           | sets_won, sets_lost, match_result                             |

`game_stat_golf`/`game_stat_wrestling` (schema/stats/golf.ts,
schema/stats/wrestling.ts) still exist as tables — wrestling and golf
are retired (FR-039, FR-005, 002-full-season-data-rollout) and no
application code references either shape anymore, but the tables stay
in the schema graph (unused, orphaned) rather than being dropped; see
schema/index.ts's comment for why.

Each sport maps to exactly one shape via `config/school.config.ts`'s
`statShapeBySport`, which the write path (`lib/db/box-score.ts`) and the
rollup interface (`lib/rollup/`) both use to route to the correct table
— one authoritative mapping, per DES-018.

Swim & dive was removed 2026-12-12 (legal audit T2.10: no reliable data
source). Its `game_stat_swimming` and `game_stat_diving` tables were
dropped from the database (they were empty), unlike golf/wrestling
below, which predate that decision.
