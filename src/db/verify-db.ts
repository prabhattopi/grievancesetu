import { config } from "dotenv";
import { checkDatabaseHealth, getDb } from "./index";
import { grievances } from "./schema";
import { count } from "drizzle-orm";

config({ path: ".env" });
config({ path: ".env.local", override: true });

/**
 * Standalone CLI probe to verify Neon Postgres connectivity and schema tables.
 * Run with: `npx tsx src/db/verify-db.ts`
 */
async function main() {
  const health = await checkDatabaseHealth();
  console.log("Database Health:", health);

  if (!health.ok) {
    process.exitCode = 1;
    return;
  }

  const db = getDb();
  const [{ total }] = await db.select({ total: count() }).from(grievances);
  console.log(`Connected to Neon! Current grievances count: ${total}`);
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
