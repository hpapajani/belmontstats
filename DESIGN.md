# Design rules for the admin panel

Source of truth for how `/admin` looks and behaves. Comes from `design_plans/ADMIN_PANEL_OVERHAUL_PLAN.md` section 7. The admin is an **operate** surface (an app, not a marketing page): calm, dense, readable, plain words, almost no decoration.

## Page template
Header (title, ONE main action, filters) then one full-width surface. Sections are separated by a heading and a 1px divider. No boxes inside boxes. Cards only for: the crew-code panel, confirmation pop-ups, Undo toasts, banners. Shadows only on pop-ups and menus. Built in `components/admin/page-template.tsx` (`AdminPage`, `AdminSection`).

## Tokens (defined in `app/globals.css`)
Use only: `bg`, `panel`, `raise`, `line`, `fg`, `muted`, `link`, `team`, `win`, `loss`, `danger`, `warning` (and `warning-bg`, `danger-fg`). No raw Tailwind palette colors (`gray-100`, `amber-50`, `red-700`...).
- `team` (maroon): the ONE main action per screen.
- `danger`: destructive buttons only.
- `warning`: banners and nudges.

Radii: panel 18, control 16, tile 12, chip 8 (`rounded-panel`, `rounded-ctl`, `rounded-tile`, `rounded-chip`).

## Type scale (Hanken Grotesk, sentence case)
| Class | Size / line | Use |
|---|---|---|
| `.t-page-title` | 24/28 semibold | one per page |
| `.t-section` | 17/24 semibold | section headings |
| `.t-body` | 15/22 | body text |
| `.t-label` | 13/18 medium, muted | labels |
| `.t-number` | 32/36 tabular | big counts |
| `.t-code` | 40/44 tabular | crew codes |
| `.t-button` | 15 semibold | buttons |
| `.t-th` | 12 uppercase | table column headers (the only capitals) |

## Status
Never color alone: always a word or number. Status words come from `lib/game/labels.ts` (Needs stats, Stats in, Score only, No results yet, Imported). Never show raw values like `field_hockey` or `awaiting_stats`.

## Destructive actions
- Reversible (remove an athlete, ignore a name): happens at once, 6-second **Undo** toast (`components/admin/undo-toast.ts`).
- Permanent (delete game, replace or turn off an issued code, merge into a profile): `ConfirmDialog` that names the exact item and states the consequence.

## Feedback
Field mistakes inline. Finished actions as toasts (with Undo if reversible). Ongoing problems as banners (`Banner`). A row that disappears says why. After a batch, show what worked and what failed; failed items stay visible. Every empty state gives a reason and a next action (`EmptyState`).

## Accessibility floor (every page)
1. Everything works by keyboard, with a visible focus ring (from tokens).
2. Pop-ups are native `<dialog>`s that return focus to the opener.
3. Toasts and Undo are announced (Sonner live region).
4. Status is never color alone.
5. Text at least 4.5:1, UI parts at least 3:1, light and dark.
6. Landmarks (header, nav, main), one `h1` per page.
7. Tables have real column headers.
8. Keyboard shortcuts only act when their list has focus.

## Phone floor
Laptop-first. Still: tap targets at least 44px, rows wrap, edit boxes stack, no sideways scrolling at 375px.

## Glossary
Match names (was Backfill Review) · Update schedules (was Schedule Scan) · Turn off code · Replace code · Needs stats · Score only · No results yet · Imported · Stats in · Add game.
