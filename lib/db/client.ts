import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/schema";

if (!process.env.DATABASE_URL) {
  // DES-029 fail fast: an app that can't reach its database has no
  // business serving traffic.
  throw new Error("DATABASE_URL environment variable is required");
}

/**
 * DATABASE_URL goes through Supabase's transaction pooler (port 6543), so:
 * - `idle_timeout` / `max_lifetime`: give idle connections back instead of
 *   holding them forever.
 * - `connect_timeout`: fail in seconds, not minutes, when the pooler is full.
 */
function createClient() {
  return postgres(process.env.DATABASE_URL!, {
    max: process.env.NODE_ENV === "production" ? 10 : 5,
    idle_timeout: 20,
    max_lifetime: 60 * 30,
    connect_timeout: 15,
  });
}

/**
 * In `next dev` every hot reload re-evaluates this module. Without caching
 * the client on globalThis, each reload opened a brand-new pool and left the
 * old one's connections open, piling up on the pooler until requests started
 * failing ("something went wrong") and then recovering a minute later when
 * the stale connections timed out.
 */
const globalForDb = globalThis as unknown as {
  __varsityQueryClient?: ReturnType<typeof createClient>;
};

const queryClient = globalForDb.__varsityQueryClient ?? createClient();
if (process.env.NODE_ENV !== "production") {
  globalForDb.__varsityQueryClient = queryClient;
}

export const db = drizzle(queryClient, { schema });
