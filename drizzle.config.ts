import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Load `.env` first, then allow `.env.local` to override (matching Next.js convention)
config({ path: ".env" });
config({ path: ".env.local", override: true });

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is missing. Add your Neon Postgres URL to .env or .env.local before running drizzle-kit."
  );
}

/**
 * Drizzle Kit configuration for Neon Serverless PostgreSQL.
 * Points `drizzle-kit push` and `drizzle-kit generate` to our accountability schema.
 */
export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
});
