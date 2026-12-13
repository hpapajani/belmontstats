/**
 * The shot-map drawings, one per sport. They are fixed pictures we wrote ourselves (no user data
 * ever goes into them), so it is safe to draw them straight into an <svg>.
 *
 * Every drawing is to real size: soccer and field hockey in meters, basketball and ice hockey in
 * feet, lacrosse in yards. Each shows the attacking half with the goal (or hoop) at the top, and
 * each half is closed off by its halfway line (the blue line for ice hockey). Drawing order is
 * stacking order: later shapes sit on top, so the outline comes last.
 *
 * Generated from the approved mockup (design_plans/design-mockups/live-screen-phone.html).
 */
import type { LiveSport } from "@/config/live-actions";

export const FIELD_ART: Record<LiveSport, string> = {
  soccer: `<rect x="-3" y="-4" width="74" height="60.5" fill="#15523b"/>
      <rect x="30.34" y="-2.4" width="7.32" height="2.4" fill="#0a2a1f" fill-opacity=".6" stroke="#f08fb0" stroke-opacity=".95" stroke-width=".5"/>
      <g fill="none" stroke="#b6e8cc" stroke-opacity=".9" stroke-width=".5" stroke-linecap="round" stroke-linejoin="round">
        <rect x="13.84" y="0" width="40.32" height="16.5"/><rect x="24.84" y="0" width="18.32" height="5.5"/>
        <path d="M26.69 16.5 A9.15 9.15 0 0 0 41.31 16.5"/><path d="M24.85 52.5 A9.15 9.15 0 0 1 43.15 52.5"/>
        <path d="M2.8 0 A2.8 2.8 0 0 1 0 2.8"/><path d="M65.2 0 A2.8 2.8 0 0 0 68 2.8"/></g>
      <circle cx="34" cy="11" r=".85" fill="#b6e8cc"/>
      <path d="M0 0 H68 V52.5 H0 Z" fill="none" stroke="#b6e8cc" stroke-opacity=".95" stroke-width=".8" stroke-linejoin="round"/>`,
  field_hockey: `<rect x="-3" y="-4" width="61" height="53.5" fill="#13595e"/>
      <rect x="25.67" y="-2.2" width="3.66" height="2.2" fill="#08262a" fill-opacity=".6" stroke="#f08fb0" stroke-opacity=".95" stroke-width=".5"/>
      <g fill="none" stroke="#d6f0ec" stroke-opacity=".9" stroke-width=".5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M11.04 0 A14.63 14.63 0 0 0 25.67 14.63 H29.33 A14.63 14.63 0 0 0 43.96 0"/><path d="M0 22.9 H55"/></g>
      <circle cx="27.5" cy="6.4" r=".8" fill="#d6f0ec"/>
      <path d="M0 0 H55 V45.7 H0 Z" fill="none" stroke="#d6f0ec" stroke-opacity=".95" stroke-width=".8" stroke-linejoin="round"/>`,
  lacrosse: `<rect x="-3" y="-4" width="66" height="62.5" fill="#4b5f2b"/>
      <rect x="29" y="12.9" width="2" height="2.1" fill="#1c2610" fill-opacity=".6" stroke="#f08fb0" stroke-opacity=".95" stroke-width=".4"/>
      <g fill="none" stroke="#e7efd2" stroke-opacity=".9" stroke-width=".5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M0 15 H60"/><circle cx="30" cy="15" r="3"/><path d="M0 50 H60"/></g>
      <path d="M0 0 H60 V55 H0 Z" fill="none" stroke="#e7efd2" stroke-opacity=".95" stroke-width=".8" stroke-linejoin="round"/>`,
  ice_hockey: `<rect x="-3" y="-3" width="91" height="81" fill="#0d1626"/>
      <path d="M0 75 V28 A28 28 0 0 1 28 0 H57 A28 28 0 0 1 85 28 V75 Z" fill="#244563"/>
      <rect x="39.5" y="8" width="6" height="3" fill="#0d1626" fill-opacity=".55" stroke="#f08fb0" stroke-opacity=".95" stroke-width=".7"/>
      <path d="M6.2 11 H78.8" stroke="#e5484d" stroke-opacity=".9" stroke-width=".8" stroke-linecap="round"/>
      <path d="M0 75 H85" stroke="#4f86d6" stroke-opacity=".95" stroke-width="1.9"/>
      <g fill="none" stroke="#e5484d" stroke-opacity=".9" stroke-width=".7"><circle cx="20.5" cy="31" r="15"/><circle cx="64.5" cy="31" r="15"/><path d="M36.5 11 A6 6 0 0 0 48.5 11" fill="#4f86d6" fill-opacity=".4"/></g>
      <circle cx="20.5" cy="31" r="1.7" fill="#e5484d"/><circle cx="64.5" cy="31" r="1.7" fill="#e5484d"/>
      <path d="M0 75 V28 A28 28 0 0 1 28 0 H57 A28 28 0 0 1 85 28 V75 Z" fill="none" stroke="#e6edf8" stroke-opacity=".95" stroke-width="1.1" stroke-linejoin="round"/>`,
  basketball: `<rect x="-2" y="-3" width="54" height="53" fill="#a9561b"/>
    <rect x="19" y="0" width="12" height="19" fill="#7e3a10" fill-opacity=".75"/>
    <g fill="none" stroke="#f6d3a4" stroke-opacity=".95" stroke-width=".45" stroke-linecap="round" stroke-linejoin="round">
      <rect x="19" y="0" width="12" height="19"/><circle cx="25" cy="19" r="6"/>
      <path d="M5.25 0 V5.25 A19.75 19.75 0 0 0 44.75 5.25 V0"/><path d="M19 47 A6 6 0 0 1 31 47"/><path d="M22 4 H28" stroke-width=".65"/></g>
    <circle cx="25" cy="5.25" r=".8" fill="none" stroke="#f08fb0" stroke-width=".45"/>
    <path d="M0 0 H50 V47 H0 Z" fill="none" stroke="#f6d3a4" stroke-opacity=".95" stroke-width=".7" stroke-linejoin="round"/>`,
};

/** viewBox = [minX, minY, width, height]: the part of the drawing that is shown, in the sport's own units. */
export const FIELD_VIEWBOX: Record<LiveSport, [number, number, number, number]> = {
  soccer: [-3, -4, 74, 60.5],
  field_hockey: [-3, -4, 61, 53.5],
  lacrosse: [-3, -4, 66, 62.5],
  ice_hockey: [-3, -3, 91, 81],
  basketball: [-2, -3, 54, 53],
};

/** The area where a marker may be placed [minX, minY, maxX, maxY]. */
export const FIELD_BOUNDS: Record<LiveSport, [number, number, number, number]> = {
  soccer: [1.5, 1.5, 66.5, 51],
  field_hockey: [1.5, 1.5, 53.5, 44.2],
  lacrosse: [1.5, 1.5, 58.5, 53.5],
  ice_hockey: [2, 2, 83, 73],
  basketball: [1.5, 1.5, 48.5, 45.5],
};

/** Marker radius in the sport's units. */
export const MARKER_RADIUS: Record<LiveSport, number> = { soccer: 1.9, field_hockey: 1.7, lacrosse: 1.7, ice_hockey: 2.3, basketball: 1.5 };

/** Where "zoom in" aims first: the goal or hoop. */
export const GOAL_POINT: Record<LiveSport, [number, number]> = {
  soccer: [34, 0],
  field_hockey: [27.5, 0],
  lacrosse: [30, 14],
  ice_hockey: [42.5, 9],
  basketball: [25, 5],
};

/** Marker colors by action key. Goals use the app maroon-pink; made basketball shots are green. */
export const MARKER_COLOR: Record<string, string> = {
  goal: "#f08fb0",
  on_target: "#e6edf8",
  off_target: "#c4cde0",
  blocked: "#f5b94a",
  pts2: "#3ccf7f",
  pts3: "#6ee7b7",
  miss: "#d7dbe6",
};
