import { z } from "zod";

/**
 * Zod schema for GrievanceSetu environment variables.
 *
 * Why use `z.coerce.number()` for thresholds?
 * Environment variables are always strings in `process.env`. `z.coerce.number()`
 * converts `"0.78"` -> `0.78` and validates bounds (`0..1` or `0..100`) so a
 * typo like `CONFIDENCE_THRESHOLD="abc"` fails loudly instead of silently becoming `NaN`.
 */
const envSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is missing")
    .optional(),
  GEMINI_API_KEY: z
    .string()
    .min(1, "GEMINI_API_KEY is missing")
    .optional(),
  GEMINI_MODEL: z
    .string()
    .min(1)
    .default("gemini-3.5-flash-lite"),
  CONFIDENCE_THRESHOLD: z.coerce
    .number()
    .min(0)
    .max(1)
    .default(0.78),
  DUPLICATE_SIMILARITY_THRESHOLD: z.coerce
    .number()
    .min(0)
    .max(1)
    .default(0.75),
  HIGH_RISK_THRESHOLD: z.coerce
    .number()
    .min(0)
    .max(100)
    .default(70),
});

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Parses and validates environment variables from `process.env`.
 *
 * @param source - Optional overrides (useful in unit tests without mutating global `process.env`).
 * @returns Validated `AppEnv` object with safe numeric defaults for accountability thresholds.
 */
export function getEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  return envSchema.parse({
    DATABASE_URL: source.DATABASE_URL || undefined,
    GEMINI_API_KEY: source.GEMINI_API_KEY || undefined,
    GEMINI_MODEL: source.GEMINI_MODEL || undefined,
    CONFIDENCE_THRESHOLD: source.CONFIDENCE_THRESHOLD || undefined,
    DUPLICATE_SIMILARITY_THRESHOLD: source.DUPLICATE_SIMILARITY_THRESHOLD || undefined,
    HIGH_RISK_THRESHOLD: source.HIGH_RISK_THRESHOLD || undefined,
  });
}

/**
 * Checks whether both Neon Postgres and Gemini API credentials are configured.
 *
 * Why separate `getEnv()` and `getConfigStatus()`?
 * During `next build` or local UI preview, `.env.local` might not exist yet.
 * Returning a structured status object lets `/api/health` and the UI report exact
 * missing keys cleanly instead of crashing the entire Next.js server at import time.
 *
 * @returns An object indicating readiness for DB, Gemini LLM, and overall live mode.
 */
export function getConfigStatus(source: Record<string, string | undefined> = process.env) {
  const env = getEnv(source);
  const hasDatabase = Boolean(
    env.DATABASE_URL && !env.DATABASE_URL.includes("YOUR_PASSWORD")
  );
  const hasGemini = Boolean(
    env.GEMINI_API_KEY && !env.GEMINI_API_KEY.includes("YOUR_FREE_GEMINI_API_KEY")
  );

  return {
    hasDatabase,
    hasGemini,
    isFullyConfigured: hasDatabase && hasGemini,
    geminiModel: env.GEMINI_MODEL,
    thresholds: {
      confidence: env.CONFIDENCE_THRESHOLD,
      duplicateSimilarity: env.DUPLICATE_SIMILARITY_THRESHOLD,
      highRisk: env.HIGH_RISK_THRESHOLD,
    },
  };
}
