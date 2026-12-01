import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { sql } from "drizzle-orm";
import * as schema from "./schema";
import { getEnv } from "@/lib/env";

type DatabaseInstance = NeonHttpDatabase<typeof schema>;

let cachedDb: DatabaseInstance | null = null;

/**
 * Returns a memoized Drizzle ORM instance backed by Neon's HTTP serverless driver.
 *
 * Why lazy initialization (`getDb()`) instead of top-level `export const db = drizzle(...)`?
 * Next.js 16 evaluates route modules during `next build`. Lazy initialization ensures
 * builds succeed even when `.env` is absent in CI, while failing clearly at runtime
 * if `DATABASE_URL` is missing or still has placeholder credentials.
 *
 * @returns Configured `NeonHttpDatabase<typeof schema>` instance.
 * @throws Error if `DATABASE_URL` is missing or unconfigured.
 */
export function getDb(): DatabaseInstance {
  if (cachedDb) {
    return cachedDb;
  }

  const { DATABASE_URL } = getEnv();
  if (!DATABASE_URL || DATABASE_URL.includes("YOUR_PASSWORD")) {
    throw new Error(
      "DATABASE_URL is not configured. Please add your Neon Postgres connection string in .env or .env.local."
    );
  }

  const client = neon(DATABASE_URL);
  cachedDb = drizzle(client, { schema });
  return cachedDb;
}

/**
 * Runs a lightweight `SELECT 1` probe against Neon Postgres to verify connectivity.
 *
 * @returns `{ ok: true, latencyMs }` when reachable, or `{ ok: false, error, latencyMs }` on failure.
 */
export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  latencyMs: number;
  error?: string;
}> {
  const startedAt = Date.now();
  try {
    const db = getDb();
    await db.execute(sql`SELECT 1`);
    return { ok: true, latencyMs: Date.now() - startedAt };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : "Unknown database error",
    };
  }
}
