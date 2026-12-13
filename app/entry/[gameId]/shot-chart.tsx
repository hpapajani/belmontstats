"use client";

import { useState, useRef, useId } from "react";
import type { EntryPageAthlete } from "@/lib/db/entry-page-data";
import {
  RotateCcw,
  Trash2,
  Plus,
  Crosshair,
  AlertCircle,
} from "lucide-react";

import {
  type ShotOutcome,
  type ShotMarker,
  deriveShooterStats,
} from "./field-descriptors";

export { type ShotOutcome, type ShotMarker, deriveShooterStats };

export interface ShotChartProps {
  sport: string;
  roster: EntryPageAthlete[];
  markers: ShotMarker[];
  onAddMarker: (marker: Omit<ShotMarker, "id" | "createdAt">) => void;
  onRemoveMarker: (id: string) => void;
  onClearAllMarkers?: () => void;
  activeShooterId?: string | null;
  onSelectActiveShooter?: (athleteId: string | null) => void;
}

export const OUTCOME_CONFIG: Record<
  ShotOutcome,
  { label: string; color: string; bg: string; border: string; badge: string; hex: string }
> = {
  goal: {
    label: "Goal",
    color: "text-emerald-700",
    bg: "bg-emerald-50",
    border: "border-emerald-500",
    badge: "bg-emerald-600 text-white",
    hex: "#10b981",
  },
  on_target: {
    label: "On Target / Saved",
    color: "text-blue-700",
    bg: "bg-blue-50",
    border: "border-blue-500",
    badge: "bg-blue-600 text-white",
    hex: "#2563eb",
  },
  off_target: {
    label: "Off Target",
    color: "text-slate-700",
    bg: "bg-slate-50",
    border: "border-slate-400",
    badge: "bg-slate-500 text-white",
    hex: "#64748b",
  },
  blocked: {
    label: "Blocked",
    color: "text-amber-800",
    bg: "bg-amber-50",
    border: "border-amber-500",
    badge: "bg-amber-500 text-white",
    hex: "#f59e0b",
  },
};

export function ShotChart({
  sport,
  roster,
  markers,
  onAddMarker,
  onRemoveMarker,
  onClearAllMarkers,
  activeShooterId,
  onSelectActiveShooter,
}: ShotChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selectedOutcome, setSelectedOutcome] = useState<ShotOutcome>("goal");
  const [pendingCoord, setPendingCoord] = useState<{ x: number; y: number } | null>(null);
  const [selectedShooterId, setSelectedShooterId] = useState<string>(
    activeShooterId ?? roster[0]?.id ?? "unattributed",
  );
  const [selectedPeriod, setSelectedPeriod] = useState<string>("1st Half");
  const [filterShooterId, setFilterShooterId] = useState<string>("all");
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const shooterSelectId = useId();
  const periodSelectId = useId();

  // If parent changed activeShooterId, update local selection
  if (activeShooterId && activeShooterId !== selectedShooterId && selectedShooterId !== "unattributed") {
    // Only update if not currently customized in modal
  }

  function handleSvgClick(e: React.MouseEvent<SVGSVGElement>) {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const clientX = e.clientX;
    const clientY = e.clientY;
    const xPct = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(2, Math.min(98, ((clientY - rect.top) / rect.height) * 100));

    const roundX = Math.round(xPct * 10) / 10;
    const roundY = Math.round(yPct * 10) / 10;

    setPendingCoord({ x: roundX, y: roundY });
  }

  function confirmAddShot() {
    if (!pendingCoord) return;
    const athlete = roster.find((a) => a.id === selectedShooterId);
    const athleteName = athlete
      ? `${athlete.firstName} ${athlete.lastName}`
      : "Unattributed Team Shot";
    const jerseyNumber = athlete ? athlete.jerseyNumber : null;

    onAddMarker({
      athleteId: selectedShooterId,
      athleteName,
      jerseyNumber,
      x: pendingCoord.x,
      y: pendingCoord.y,
      outcome: selectedOutcome,
      period: selectedPeriod,
    });

    setPendingCoord(null);
  }

  function handleUndoLast() {
    if (markers.length === 0) return;
    const lastMarker = markers[markers.length - 1];
    if (lastMarker) {
      onRemoveMarker(lastMarker.id);
    }
  }

  const displayedMarkers =
    filterShooterId === "all"
      ? markers
      : markers.filter((m) => m.athleteId === filterShooterId);

  return (
    <div className="space-y-4">
      {/* Pitch Header / Instructions */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
        <div className="flex items-center gap-2">
          <Crosshair className="h-4 w-4 text-maroon" />
          <span>
            <strong>Tap anywhere on the pitch</strong> to place a shot marker.
          </span>
        </div>
        <div className="flex items-center gap-2">
          {markers.length > 0 && (
            <button
              type="button"
              onClick={handleUndoLast}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
              Undo Last Shot
            </button>
          )}
          {markers.length > 1 && onClearAllMarkers && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Clear all shot markers from the chart?")) {
                  onClearAllMarkers();
                }
              }}
              className="text-xs text-red-600 hover:underline"
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* Outcome Legend & Active Shooter Selector */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={shooterSelectId} className="mb-1 block text-xs font-semibold text-slate-600">
            Active Shooter (for next tap)
          </label>
          <select
            id={shooterSelectId}
            value={selectedShooterId}
            onChange={(e) => {
              setSelectedShooterId(e.target.value);
              onSelectActiveShooter?.(e.target.value === "unattributed" ? null : e.target.value);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-navy outline-none focus:border-maroon focus:ring-1 focus:ring-maroon"
          >
            <option value="unattributed">❓ Unattributed Team Shot</option>
            {roster.map((a) => (
              <option key={a.id} value={a.id}>
                {a.jerseyNumber != null ? `#${a.jerseyNumber} ` : ""}
                {a.firstName} {a.lastName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="mb-1 block text-xs font-semibold text-slate-600">Default Outcome</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {(Object.keys(OUTCOME_CONFIG) as ShotOutcome[]).map((outcome) => {
              const cfg = OUTCOME_CONFIG[outcome];
              const isSelected = selectedOutcome === outcome;
              return (
                <button
                  key={outcome}
                  type="button"
                  onClick={() => setSelectedOutcome(outcome)}
                  className={`flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold transition ${
                    isSelected
                      ? `${cfg.bg} ${cfg.border} ${cfg.color} ring-2 ring-maroon`
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: cfg.hex }}
                  />
                  <span className="truncate">{cfg.label.split(" ")[0]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Interactive Pitch Diagram */}
      <div className="relative overflow-hidden rounded-2xl border-2 border-slate-200 bg-slate-900 shadow-md">
        <svg
          ref={svgRef}
          onClick={handleSvgClick}
          viewBox="0 0 600 420"
          className="w-full cursor-crosshair select-none"
          style={{ maxHeight: "460px", touchAction: "manipulation" }}
        >
          {/* Surface Background & Sport-Specific Markings */}
          {sport === "ice_hockey" ? (
            <IceHockeyRinkSVG />
          ) : sport === "lacrosse" ? (
            <LacrosseFieldSVG />
          ) : (
            <SoccerPitchSVG isFieldHockey={sport === "field_hockey"} />
          )}

          {/* Placed Markers */}
          {displayedMarkers.map((m, index) => {
            const cfg = OUTCOME_CONFIG[m.outcome];
            const isUnattributed = m.athleteId === "unattributed";
            return (
              <g
                key={m.id}
                transform={`translate(${(m.x / 100) * 600}, ${(m.y / 100) * 420})`}
                className="cursor-pointer transition-transform hover:scale-125"
                onClick={(e) => {
                  e.stopPropagation();
                  setDeleteConfirmId(m.id);
                }}
              >
                {/* Glow ring for goals */}
                {m.outcome === "goal" && (
                  <circle
                    r="12"
                    fill="none"
                    stroke={cfg.hex}
                    strokeWidth="2"
                    strokeOpacity="0.4"
                    className="animate-pulse"
                  />
                )}
                {/* Main Marker Circle */}
                <circle
                  r="8"
                  fill={cfg.hex}
                  stroke="#ffffff"
                  strokeWidth="2"
                  className="shadow-sm"
                />
                {/* Jersey number or index text */}
                <text
                  textAnchor="middle"
                  dy="3.5"
                  fontSize="8"
                  fontWeight="bold"
                  fill="#ffffff"
                  pointerEvents="none"
                >
                  {isUnattributed
                    ? "?"
                    : m.jerseyNumber != null
                      ? m.jerseyNumber
                      : index + 1}
                </text>
              </g>
            );
          })}

          {/* Pending Placement Reticle */}
          {pendingCoord && (
            <g
              transform={`translate(${(pendingCoord.x / 100) * 600}, ${(pendingCoord.y / 100) * 420})`}
            >
              <circle
                r="14"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2"
                strokeDasharray="3 3"
                className="animate-spin"
              />
              <circle
                r="6"
                fill={OUTCOME_CONFIG[selectedOutcome].hex}
                stroke="#ffffff"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>

        {/* Pitch overlay details */}
        <div className="pointer-events-none absolute bottom-2 left-3 text-[10px] tracking-wider text-white/70 uppercase">
          {sport === "ice_hockey"
            ? "Offensive Zone (Attacking Top Goal)"
            : sport === "field_hockey"
              ? "Attacking 23m & Striking Circle"
              : sport === "lacrosse"
                ? "Offensive Zone & Crease"
                : "Attacking Final Third & Penalty Box"}
        </div>
      </div>

      {/* Placement Confirmation Bar / Modal (Appears when pitch is tapped) */}
      {pendingCoord && (
        <div className="rounded-xl border-2 border-maroon bg-white p-4 shadow-lg ring-2 ring-maroon/20">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-maroon text-xs font-bold text-white">
                ✓
              </span>
              <h3 className="font-display text-sm font-bold text-navy uppercase">
                Confirm Placed Shot
              </h3>
            </div>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-600">
              ({pendingCoord.x}%, {pendingCoord.y}%)
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="confirmShooter" className="block text-xs font-semibold text-slate-600">
                Shooter
              </label>
              <select
                id="confirmShooter"
                value={selectedShooterId}
                onChange={(e) => setSelectedShooterId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
              >
                <option value="unattributed">❓ Unattributed Team Shot</option>
                {roster.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.jerseyNumber != null ? `#${a.jerseyNumber} ` : ""}
                    {a.firstName} {a.lastName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-600">Outcome</span>
              <div className="mt-1 grid grid-cols-2 gap-1">
                {(Object.keys(OUTCOME_CONFIG) as ShotOutcome[]).map((outcome) => {
                  const cfg = OUTCOME_CONFIG[outcome];
                  const isSel = selectedOutcome === outcome;
                  return (
                    <button
                      key={outcome}
                      type="button"
                      onClick={() => setSelectedOutcome(outcome)}
                      className={`rounded-md border px-2 py-1 text-xs font-semibold transition ${
                        isSel
                          ? `${cfg.bg} ${cfg.border} ${cfg.color} ring-1 ring-maroon`
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {cfg.label.split(" ")[0]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor={periodSelectId} className="block text-xs font-semibold text-slate-600">
                Period / Half
              </label>
              <select
                id={periodSelectId}
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
              >
                <option value="1st Half">1st Half / 1st Period</option>
                <option value="2nd Half">2nd Half / 2nd Period</option>
                <option value="3rd Period">3rd Period (Hockey)</option>
                <option value="Overtime">Overtime / Shootout</option>
              </select>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingCoord(null)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmAddShot}
              className="inline-flex items-center gap-1.5 rounded-md bg-maroon px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-maroon-light"
            >
              <Plus className="h-4 w-4" />
              Save Shot Marker
            </button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal for marker click */}
      {deleteConfirmId && (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-red-600" />
            <span>Remove this shot marker from the pitch and shot log?</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDeleteConfirmId(null)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-700"
            >
              Keep
            </button>
            <button
              type="button"
              onClick={() => {
                onRemoveMarker(deleteConfirmId);
                setDeleteConfirmId(null);
              }}
              className="rounded bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-700"
            >
              Delete Shot
            </button>
          </div>
        </div>
      )}

      {/* Shot Log Section */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-sm font-bold text-navy uppercase">
              Shot Log ({displayedMarkers.length}{" "}
              {displayedMarkers.length === 1 ? "shot" : "shots"})
            </h3>
            {filterShooterId !== "all" && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                Filtered
              </span>
            )}
          </div>

          {/* Filter dropdown */}
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Filter by:</span>
            <select
              value={filterShooterId}
              onChange={(e) => setFilterShooterId(e.target.value)}
              className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700"
            >
              <option value="all">All Shooters</option>
              <option value="unattributed">Unattributed Shots</option>
              {roster.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.firstName} {a.lastName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {displayedMarkers.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No shots logged yet. Tap on the pitch above to record shot locations and outcomes.
          </div>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {displayedMarkers.map((marker, idx) => {
              const cfg = OUTCOME_CONFIG[marker.outcome];
              return (
                <div
                  key={marker.id}
                  className="flex items-center justify-between py-2.5 text-xs hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 font-mono text-[10px] font-bold text-slate-600">
                      {idx + 1}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-navy">
                          {marker.athleteId === "unattributed" ? (
                            <span className="text-slate-500 italic">Unattributed Shot</span>
                          ) : (
                            <>
                              {marker.jerseyNumber != null && (
                                <span className="mr-1 rounded bg-slate-100 px-1 font-mono text-[10px] text-slate-600">
                                  #{marker.jerseyNumber}
                                </span>
                              )}
                              {marker.athleteName}
                            </>
                          )}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${cfg.badge}`}
                        >
                          {cfg.label}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {marker.period ?? "Game"} • Pitch ({marker.x}%, {marker.y}%)
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveMarker(marker.id)}
                    title="Delete shot"
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Authentic Soccer & Field Hockey Pitch Diagram (Offensive Zone / Final Third)
 */
function SoccerPitchSVG({ isFieldHockey }: { isFieldHockey: boolean }) {
  return (
    <>
      <defs>
        <pattern id="grass" width="40" height="40" patternUnits="userSpaceOnUse">
          <rect width="40" height="40" fill="#1b4d3e" />
          <rect width="20" height="40" fill="#1e5444" />
        </pattern>
      </defs>

      {/* Field Background */}
      <rect width="600" height="420" fill="url(#grass)" />

      {/* Outer Boundary */}
      <rect
        x="30"
        y="20"
        width="540"
        height="380"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3"
        strokeOpacity="0.8"
      />

      {/* Goal Line & Goal Mouth at Top */}
      <rect
        x="240"
        y="6"
        width="120"
        height="14"
        fill="#ffffff"
        fillOpacity="0.15"
        stroke="#ffffff"
        strokeWidth="2"
      />

      {isFieldHockey ? (
        /* Field Hockey Striking Circle (The D) ~ 16yd / 14.6m radius from goalposts */
        <>
          <path
            d="M 200,20 L 200,100 A 100,100 0 0,0 400,100 L 400,20"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2.5"
            strokeOpacity="0.9"
          />
          {/* 5m Dashed Outer Circle */}
          <path
            d="M 170,20 L 170,120 A 130,130 0 0,0 430,120 L 430,20"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2"
            strokeDasharray="6 6"
            strokeOpacity="0.6"
          />
          {/* Penalty Stroke Spot (6.4m from goal) */}
          <circle cx="300" cy="70" r="3" fill="#ffffff" />
          {/* 23-meter Line */}
          <line
            x1="30"
            y1="220"
            x2="570"
            y2="220"
            stroke="#ffffff"
            strokeWidth="2"
            strokeDasharray="8 6"
            strokeOpacity="0.7"
          />
        </>
      ) : (
        /* Soccer Penalty Area & Goal Area */
        <>
          {/* 6-Yard Box */}
          <rect
            x="220"
            y="20"
            width="160"
            height="50"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2"
            strokeOpacity="0.9"
          />
          {/* 18-Yard Penalty Box */}
          <rect
            x="140"
            y="20"
            width="320"
            height="140"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2.5"
            strokeOpacity="0.9"
          />
          {/* Penalty Spot */}
          <circle cx="300" cy="110" r="3.5" fill="#ffffff" />
          {/* Penalty Arc */}
          <path
            d="M 230,160 A 70,70 0 0,0 370,160"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2"
            strokeOpacity="0.8"
          />
          {/* Midfield Line at Bottom */}
          <line
            x1="30"
            y1="390"
            x2="570"
            y2="390"
            stroke="#ffffff"
            strokeWidth="2.5"
            strokeOpacity="0.9"
          />
          {/* Center Circle Arc */}
          <path
            d="M 220,390 A 80,80 0 0,1 380,390"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2"
            strokeOpacity="0.8"
          />
          <circle cx="300" cy="390" r="3" fill="#ffffff" />
          {/* Corner Arcs */}
          <path d="M 30,35 A 15,15 0 0,0 45,20" fill="none" stroke="#ffffff" strokeWidth="2" />
          <path d="M 570,35 A 15,15 0 0,1 555,20" fill="none" stroke="#ffffff" strokeWidth="2" />
        </>
      )}
    </>
  );
}

/**
 * Authentic Lacrosse Field Diagram (Attacking Offensive Half)
 */
function LacrosseFieldSVG() {
  return (
    <>
      <rect width="600" height="420" fill="#1e4d2b" />
      {/* Outer Boundaries */}
      <rect
        x="30"
        y="20"
        width="540"
        height="380"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3"
        strokeOpacity="0.85"
      />
      {/* Goal Crease (Circle with radius ~ 9ft) */}
      <circle
        cx="300"
        cy="90"
        r="45"
        fill="#ffffff"
        fillOpacity="0.08"
        stroke="#ffffff"
        strokeWidth="2.5"
      />
      {/* Goal Cage (Triangle / Square) */}
      <rect x="285" y="80" width="30" height="20" fill="#ffffff" fillOpacity="0.3" stroke="#ffffff" />
      {/* Goal Line Extended (GLE) */}
      <line x1="200" y1="90" x2="400" y2="90" stroke="#ffffff" strokeWidth="1.5" strokeOpacity="0.6" />
      {/* Attack Area Line / Restraining Line */}
      <line x1="30" y1="210" x2="570" y2="210" stroke="#ffffff" strokeWidth="2.5" strokeOpacity="0.85" />
      {/* Midfield Line */}
      <line x1="30" y1="390" x2="570" y2="390" stroke="#ffffff" strokeWidth="3" strokeOpacity="0.9" />
      {/* Center Faceoff X */}
      <line x1="290" y1="380" x2="310" y2="400" stroke="#ffffff" strokeWidth="2" />
      <line x1="310" y1="380" x2="290" y2="400" stroke="#ffffff" strokeWidth="2" />
      {/* Wing Area Lines */}
      <line x1="150" y1="210" x2="150" y2="390" stroke="#ffffff" strokeWidth="1.5" strokeOpacity="0.6" />
      <line x1="450" y1="210" x2="450" y2="390" stroke="#ffffff" strokeWidth="1.5" strokeOpacity="0.6" />
    </>
  );
}

/**
 * Authentic Ice Hockey Rink Diagram (Attacking Offensive Zone)
 */
function IceHockeyRinkSVG() {
  return (
    <>
      {/* Ice Surface */}
      <rect width="600" height="420" fill="#e8f1f5" />
      {/* Rink Boards (Rounded Corners) */}
      <rect
        x="30"
        y="15"
        width="540"
        height="390"
        rx="60"
        fill="none"
        stroke="#2c3e50"
        strokeWidth="4"
      />

      {/* Goal Line (Thin Red Line) */}
      <line x1="75" y1="65" x2="525" y2="65" stroke="#dc2626" strokeWidth="2" />

      {/* Goal Crease (Semi-circle at center of goal line) */}
      <path
        d="M 275,65 A 25,25 0 0,0 325,65"
        fill="#93c5fd"
        fillOpacity="0.4"
        stroke="#dc2626"
        strokeWidth="2"
      />
      {/* Goal Net Behind Line */}
      <rect x="282" y="45" width="36" height="20" fill="#dc2626" fillOpacity="0.2" stroke="#dc2626" strokeWidth="1.5" />

      {/* Trapezoid Behind Goal */}
      <polygon
        points="250,15 270,65 330,65 350,15"
        fill="none"
        stroke="#dc2626"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />

      {/* Faceoff Spots and Circles in Offensive Zone */}
      {/* Left Faceoff Circle */}
      <circle cx="160" cy="130" r="50" fill="none" stroke="#dc2626" strokeWidth="2" />
      <circle cx="160" cy="130" r="4" fill="#dc2626" />
      {/* Right Faceoff Circle */}
      <circle cx="440" cy="130" r="50" fill="none" stroke="#dc2626" strokeWidth="2" />
      <circle cx="440" cy="130" r="4" fill="#dc2626" />

      {/* Blue Line (Offensive Zone boundary) */}
      <rect x="30" y="270" width="540" height="6" fill="#2563eb" />

      {/* Center Red Line at Bottom */}
      <rect x="30" y="380" width="540" height="6" fill="#dc2626" stroke="#ffffff" strokeWidth="1" strokeDasharray="10 6" />

      {/* Neutral Zone Faceoff Dots */}
      <circle cx="160" cy="330" r="4" fill="#dc2626" />
      <circle cx="440" cy="330" r="4" fill="#dc2626" />
    </>
  );
}


