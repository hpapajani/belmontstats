"use client";

import Link from "next/link";
import { useState } from "react";
import type {
  CompareWidget,
  LeadersWidget,
  MultiWidget,
  PerformanceWidget,
  PlayerWidget,
  RecordWidget,
  ResultsWidget,
  RosterWidget,
  ScheduleWidget,
  ScoreWidget,
  Widget,
} from "@/lib/ai-search/types";

/**
 * Widgets are drawn from JSON the server built from database rows. Sorting,
 * "show all" and tabs run here in the browser; a tap never calls Gemini.
 */
export function WidgetView({ widget }: { widget: Widget }) {
  switch (widget.kind) {
    case "leaders":
      return <Leaders w={widget} />;
    case "record":
      return <Record w={widget} />;
    case "score":
      return <Score w={widget} />;
    case "schedule":
      return <Schedule w={widget} />;
    case "results":
      return <Results w={widget} />;
    case "roster":
      return <Roster w={widget} />;
    case "multi":
      return <Multi w={widget} />;
    case "compare":
      return <Compare w={widget} />;
    case "player":
      return <Player w={widget} />;
    case "performance":
      return <Performance w={widget} />;
  }
}

const fmt = (key: string, v: number): string =>
  key === "shotPct" ? v.toFixed(3).replace(/^0/, "") : String(v);

function Leaders({ w }: { w: LeadersWidget }) {
  const [sort, setSort] = useState(w.defaultSort);
  const [all, setAll] = useState(false);
  const rows = [...w.rows].sort((a, b) => (b.values[sort] ?? 0) - (a.values[sort] ?? 0) || a.name.localeCompare(b.name));
  const shown = all ? rows : rows.slice(0, 5);
  return (
    <section className="sx-wd">
      <div className="sx-ph">
        <h2>{w.title}</h2>
        <div className="sx-seg" role="group" aria-label="Sort by">
          {w.columns.map((c) => (
            <button key={c.key} type="button" aria-pressed={c.key === sort} onClick={() => setSort(c.key)}>
              {c.label.charAt(0).toUpperCase() + c.label.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <div className="sx-tw">
        <table>
          <thead>
            <tr>
              <th />
              <th className="l">Player</th>
              {w.columns.map((c) => (
                <th key={c.key}>{c.abbr}</th>
              ))}
              <th>GP</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.athleteId}>
                <td className="rk">{i + 1}</td>
                <td className="l">
                  <Link className="sx-lnk" href={`/athlete/${r.athleteId}`}>
                    {r.name}
                  </Link>
                </td>
                {w.columns.map((c) => (
                  <td key={c.key} className={c.key === sort && i === 0 ? "hl" : undefined}>
                    {fmt(c.key, r.values[c.key] ?? 0)}
                  </td>
                ))}
                <td>{r.gp}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 5 && (
        <button type="button" className="sx-more" onClick={() => setAll((v) => !v)}>
          {all ? "Show top 5" : `Show all ${rows.length}`}
        </button>
      )}
      <p className="sx-cov">{w.coverage}</p>
    </section>
  );
}

function Record({ w }: { w: RecordWidget }) {
  return (
    <section className="sx-wd">
      <div className="sx-ph">
        <h2>{w.title}</h2>
        {w.teamHref && (
          <Link className="sx-lnk" href={w.teamHref}>
            Team page
          </Link>
        )}
      </div>
      <div className="sx-tiles">
        {w.tiles.map((t) => (
          <div key={t.label}>
            <b>{t.value}</b>
            <span>{t.label}</span>
          </div>
        ))}
      </div>
      <div className="sx-ph" style={{ margin: "14px 0 8px" }}>
        <h2 style={{ fontSize: "1rem" }}>Last {w.last5.length} games</h2>
        <span className="muted">Newest first</span>
      </div>
      <div className="sx-form">
        {w.last5.map((g) => (
          <Link key={g.href + g.score} href={g.href} className={g.result.toLowerCase()} aria-label={`${g.result === "W" ? "Win" : g.result === "L" ? "Loss" : "Tie"} ${g.score} against ${g.opponent}`}>
            <span className={g.result === "W" ? "sx-w" : g.result === "L" ? "sx-l" : "sx-t"}>{g.result}</span> {g.score}
            <small>{g.opponent}</small>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Score({ w }: { w: ScoreWidget }) {
  return (
    <Link className="sx-wd" href={w.href}>
      <div className="sx-ph">
        <h2>{w.title}</h2>
        <span className="muted">{w.date}</span>
      </div>
      <div className="sx-score">
        <div className="nm">{w.home.name}</div>
        <div className="sc">
          {w.score}
          <small>{w.status}</small>
        </div>
        <div className="nm">{w.away.name}</div>
      </div>
      {w.note && <p className="sx-cov">{w.note}</p>}
    </Link>
  );
}

function Schedule({ w }: { w: ScheduleWidget }) {
  return (
    <section className="sx-wd">
      <div className="sx-ph">
        <h2>{w.title}</h2>
        <Link className="sx-lnk" href={w.link.href}>
          {w.link.label}
        </Link>
      </div>
      <div className="sx-tw">
        <table>
          <thead>
            <tr>
              <th className="l">Date</th>
              <th className="l" />
              <th className="l">Opponent</th>
            </tr>
          </thead>
          <tbody>
            {w.rows.map((r) => (
              <tr key={r.href}>
                <td className="l" style={{ fontWeight: r.ask ? 800 : 400 }}>{r.date}</td>
                <td className="l" style={{ fontWeight: r.ask ? 700 : 400, color: r.ask ? "var(--text)" : "var(--muted)" }}>{r.homeAway}</td>
                <td className="l">
                  <Link className="sx-lnk" href={r.href} style={{ fontWeight: r.ask ? 800 : 600 }}>
                    {r.opponent}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Results({ w }: { w: ResultsWidget }) {
  return (
    <section className="sx-wd">
      <div className="sx-ph">
        <h2>{w.title}</h2>
        <Link className="sx-lnk" href={w.link.href}>
          {w.link.label}
        </Link>
      </div>
      <div className="sx-tw">
        <table>
          <thead>
            <tr>
              <th className="l">Date</th>
              <th className="l" />
              <th className="l">Opponent</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {w.rows.map((r) => (
              <tr key={r.href}>
                <td className="l" style={{ fontWeight: 400, color: "var(--muted)" }}>{r.date}</td>
                <td className="l" style={{ fontWeight: 400, color: "var(--muted)" }}>{r.homeAway}</td>
                <td className="l">
                  <Link className="sx-lnk" href={r.href}>
                    {r.opponent}
                  </Link>
                </td>
                <td>
                  <Link href={r.href}>
                    <span className={r.result === "W" ? "sx-w" : r.result === "L" ? "sx-l" : "sx-t"}>{r.result}</span> {r.score}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {w.note && <p className="sx-cov">{w.note}</p>}
    </section>
  );
}

function Roster({ w }: { w: RosterWidget }) {
  const [all, setAll] = useState(false);
  const shown = all ? w.players : w.players.slice(0, 8);
  return (
    <section className="sx-wd">
      <div className="sx-ph">
        <h2>{w.title}</h2>
        <span className="muted">{w.count} players</span>
      </div>
      <ul className="sx-roster">
        {shown.map((p) => (
          <li key={p.id}>
            <Link href={`/athlete/${p.id}`}>
              <span className="no">{p.number ?? "-"}</span>
              <span className="nm">{p.name}</span>
            </Link>
          </li>
        ))}
      </ul>
      {w.players.length > 8 && (
        <button type="button" className="sx-more" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${w.players.length}`}
        </button>
      )}
    </section>
  );
}

function Multi({ w }: { w: MultiWidget }) {
  return (
    <section className="sx-wd">
      <div className="sx-ph">
        <h2>{w.title}</h2>
        <span className="muted">{w.rows.length} athletes</span>
      </div>
      <ul className="sx-ms">
        {w.rows.map((r) => (
          <li key={r.id}>
            <Link className="sx-lnk" href={`/athlete/${r.id}`}>
              {r.name}
            </Link>
            <span className="sx-pills">
              {r.sports.map((s) => (
                <span key={s}>{s}</span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Compare({ w }: { w: CompareWidget }) {
  const [a, b] = w.head;
  return (
    <section className="sx-wd">
      <div className="sx-ph">
        <h2>{w.title}</h2>
        {w.subtitle && <span className="muted">{w.subtitle}</span>}
      </div>
      <div className="sx-cmp">
        <div className="head">
          <div className="nm">
            {a?.href ? <Link href={a.href}>{a.name}</Link> : a?.name}
            {a?.sub && <small>{a.sub}</small>}
          </div>
          <span className="vs">vs</span>
          <div className="nm">
            {b?.href ? <Link href={b.href}>{b.name}</Link> : b?.name}
            {b?.sub && <small>{b.sub}</small>}
          </div>
        </div>
        {w.rows.map((r) => (
          <div className="r" key={r.label}>
            {r.a === null ? <span className="na">no stats</span> : <span>{r.aBest ? <span className="chip">{r.a}</span> : r.a}</span>}
            <span className="lb">{r.label}</span>
            {r.b === null ? <span className="na">no stats</span> : <span>{r.bBest ? <span className="chip">{r.b}</span> : r.b}</span>}
          </div>
        ))}
      </div>
      <p className="sx-cov">{w.coverage}</p>
    </section>
  );
}

function Player({ w }: { w: PlayerWidget }) {
  return (
    <section className="sx-wd">
      <div className="sx-ph">
        <h2>{w.name}</h2>
        <Link className="sx-lnk" href={w.href}>
          Full profile
        </Link>
      </div>
      {w.classLabel && <p className="muted" style={{ marginBottom: 8 }}>{w.classLabel}</p>}
      {w.teams.map((t) => (
        <div key={t.href} className="sx-pt">
          <div className="sx-ph">
            <h2 style={{ fontSize: "1rem" }}>
              <Link href={t.href}>{t.label}</Link>
              {t.jersey !== null && <span className="muted"> #{t.jersey}</span>}
            </h2>
            <span className="muted">{t.seasonLabel}</span>
          </div>
          {t.tiles.length > 0 && (
            <div className="sx-tiles">
              {t.tiles.map((x) => (
                <div key={x.label}>
                  <b>{x.value}</b>
                  <span>{x.label}</span>
                </div>
              ))}
            </div>
          )}
          {t.lines.length > 0 && (
            <>
              <div className="sx-ph" style={{ margin: "14px 0 4px" }}>
                <h2 style={{ fontSize: "1rem" }}>{t.linesTitle}</h2>
              </div>
              <ul className="sx-lines">
                {t.lines.map((l) => (
                  <li key={l.label + l.value}>
                    {l.href ? <Link className="sx-lnk" href={l.href}>{l.label}</Link> : <span>{l.label}</span>}
                    <b>{l.value}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="sx-cov">{t.coverage}</p>
        </div>
      ))}
    </section>
  );
}

function Performance({ w }: { w: PerformanceWidget }) {
  return (
    <section className="sx-wd">
      <div className="sx-ph">
        <h2>{w.title}</h2>
      </div>
      {w.groups.map((g) => (
        <div key={g.label} className="sx-pt">
          {w.groups.length > 1 && (
            <div className="sx-ph">
              <h2 style={{ fontSize: "1rem" }}>{g.label}</h2>
            </div>
          )}
          <div className="sx-tw">
            <table>
              <thead>
                <tr>
                  <th />
                  <th className="l">Athlete</th>
                  <th>{w.markLabel}</th>
                  <th>Place</th>
                  <th className="l">Meet</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.athleteId}>
                    <td className="rk">{r.rank}</td>
                    <td className="l">
                      <Link className="sx-lnk" href={`/athlete/${r.athleteId}`}>
                        {r.name}
                      </Link>
                    </td>
                    <td className={r.rank === 1 ? "hl" : undefined}>{r.mark}</td>
                    <td>{r.place ?? "-"}</td>
                    <td className="l">
                      <Link className="sx-lnk" href={r.href}>
                        {r.date}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      <p className="sx-cov">{w.coverage}</p>
    </section>
  );
}
