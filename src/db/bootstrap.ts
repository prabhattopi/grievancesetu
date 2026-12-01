import { sql } from "drizzle-orm";
import { getDb } from "./index";

/**
 * Checks whether a database error was caused by missing tables/relations
 * (PostgreSQL SQLSTATE `42P01`, e.g. fresh Neon branch or dropped tables).
 */
export function isMissingRelationError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  const code = (err as { code?: string; cause?: { code?: string } }).code ??
    (err as { cause?: { code?: string } }).cause?.code;
  return (
    code === "42P01" ||
    (msg.includes("relation") && msg.includes("does not exist")) ||
    msg.includes('failed query: select "grievances"')
  );
}

/**
 * Idempotently creates all GrievanceSetu PostgreSQL enums and tables if missing.
 * Allows fresh Neon branches (or dropped schemas) to recover cleanly on request.
 */
export async function ensureSchemaTables(): Promise<void> {
  const db = getDb();

  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "grievance_status" AS ENUM (
        'RECEIVED', 'ANALYZING', 'AUTO_DISPATCHED', 'PENDING_HUMAN_APPROVAL',
        'DUPLICATE_LINKED', 'REJECTED_SPAM', 'ROLLED_BACK', 'RESOLVED'
      );
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  `);

  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "department" AS ENUM (
        'WATER_SUPPLY', 'ELECTRICITY', 'ROADS_SANITATION', 'EMERGENCY_HAZARD', 'GENERAL_CIVIC'
      );
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  `);

  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "decision_type" AS ENUM (
        'LLM_EXTRACTION', 'SCORING_DUPLICATE_RISK', 'RULE_POLICY_GATE'
      );
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  `);

  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "escalation_status" AS ENUM (
        'OPEN', 'APPROVED_DISPATCH', 'OVERRIDDEN_DISPATCH', 'REJECTED'
      );
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  `);

  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "action_type" AS ENUM (
        'AUTO_DISPATCH', 'HUMAN_DISPATCH', 'RE_ROUTE', 'ROLLBACK_CANCEL'
      );
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "grievances" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "tracking_code" text NOT NULL UNIQUE,
      "citizen_name" text DEFAULT 'Anonymous Citizen' NOT NULL,
      "citizen_contact" text,
      "raw_input" text NOT NULL,
      "language_detected" text,
      "department" "department",
      "ward_number" text,
      "location_landmark" text,
      "issue_summary" text,
      "urgency_claimed" text,
      "safety_hazards" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "status" "grievance_status" DEFAULT 'RECEIVED' NOT NULL,
      "extraction_confidence" double precision,
      "risk_score" integer,
      "duplicate_score" double precision,
      "spam_score" integer,
      "duplicate_of_id" uuid,
      "assigned_department" "department",
      "external_ticket_id" text,
      "permission_checked" text,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "decision_logs" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "grievance_id" uuid NOT NULL REFERENCES "grievances"("id") ON DELETE CASCADE,
      "step_order" integer NOT NULL,
      "agent_name" text NOT NULL,
      "decision_type" "decision_type" NOT NULL,
      "engine_or_model" text NOT NULL,
      "input_snapshot" jsonb NOT NULL,
      "output_payload" jsonb NOT NULL,
      "confidence" double precision,
      "reasoning" text NOT NULL,
      "latency_ms" integer NOT NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "action_snapshots" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "grievance_id" uuid NOT NULL REFERENCES "grievances"("id") ON DELETE CASCADE,
      "action_type" "action_type" NOT NULL,
      "actor" text NOT NULL,
      "previous_state" jsonb NOT NULL,
      "new_state" jsonb NOT NULL,
      "is_undone" boolean DEFAULT false NOT NULL,
      "undone_at" timestamp with time zone,
      "undo_reason" text,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "human_escalations" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "grievance_id" uuid NOT NULL REFERENCES "grievances"("id") ON DELETE CASCADE,
      "escalation_reason" text NOT NULL,
      "triggered_rules" jsonb NOT NULL,
      "suggested_department" "department",
      "status" "escalation_status" DEFAULT 'OPEN' NOT NULL,
      "reviewer_name" text,
      "reviewer_notes" text,
      "resolved_at" timestamp with time zone,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);
}
