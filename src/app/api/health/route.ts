import { checkDatabaseHealth } from "@/db";
import { getConfigStatus } from "@/lib/env";
import { jsonOk } from "@/lib/api-response";

/**
 * GET /api/health
 * Reports Neon Postgres reachability, latency, Gemini config readiness,
 * and active Accountability Layer thresholds.
 */
export async function GET() {
  const config = getConfigStatus();
  const database = await checkDatabaseHealth();

  return jsonOk({
    status: config.isFullyConfigured && database.ok ? "ok" : "degraded",
    database,
    config,
    timestamp: new Date().toISOString(),
  });
}
