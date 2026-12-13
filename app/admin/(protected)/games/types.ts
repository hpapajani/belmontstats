import type { GameStatus } from "@/lib/game/effective-status";

export interface EditableGame {
  gameId: string;
  team: string;
  opponent: string;
  date: string;
  homeAway: "home" | "away";
  pinStatus: "active" | "revoked";
  teamScore?: number | null;
  opponentScore?: number | null;
  startTime?: string | null;
  eventName?: string | null;
}

export interface AdminGameRow {
  gameId: string;
  teamId: string;
  team: string;
  opponent: string;
  date: string;
  homeAway: "home" | "away";
  gameStatus: GameStatus;
  pinStatus: "active" | "revoked";
  teamScore?: number | null;
  opponentScore?: number | null;
  startTime?: string | null;
  eventName?: string | null;
}

export interface EditGameInput {
  gameId: string;
  opponent?: string;
  date?: string;
  homeAway?: "home" | "away";
  teamScore?: number | null;
  opponentScore?: number | null;
  startTime?: string | null;
  eventName?: string | null;
  ipAddress: string;
}

export interface TeamOption {
  teamId: string;
  label: string;
}
