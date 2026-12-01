import { relations } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * -----------------------------------------------------------------------------
 * 1. PostgreSQL Enums (Strict State Machine & Typed Accountability Vocabulary)
 * -----------------------------------------------------------------------------
 * Why use pgEnum instead of plain text?
 * The hackathon requires clear workflow states and typed decisions. Database-level
 * enums guarantee that no agent or API call can accidentally write an invalid
 * status, department, or decision type.
 */

export const grievanceStatusEnum = pgEnum("grievance_status", [
  "RECEIVED",
  "ANALYZING",
  "AUTO_DISPATCHED",
  "PENDING_HUMAN_APPROVAL",
  "DUPLICATE_LINKED",
  "REJECTED_SPAM",
  "ROLLED_BACK",
  "RESOLVED",
]);

export const departmentEnum = pgEnum("department", [
  "WATER_SUPPLY",
  "ELECTRICITY",
  "ROADS_SANITATION",
  "EMERGENCY_HAZARD",
  "GENERAL_CIVIC",
]);

export const decisionTypeEnum = pgEnum("decision_type", [
  "LLM_EXTRACTION",
  "SCORING_DUPLICATE_RISK",
  "RULE_POLICY_GATE",
]);

export const escalationStatusEnum = pgEnum("escalation_status", [
  "OPEN",
  "APPROVED_DISPATCH",
  "OVERRIDDEN_DISPATCH",
  "REJECTED",
]);

export const actionTypeEnum = pgEnum("action_type", [
  "AUTO_DISPATCH",
  "HUMAN_DISPATCH",
  "RE_ROUTE",
  "ROLLBACK_CANCEL",
]);

/**
 * -----------------------------------------------------------------------------
 * 2. Core Table: `grievances`
 * -----------------------------------------------------------------------------
 * Stores each citizen complaint, its extracted structured fields, scores,
 * permission check verdict, and live workflow state.
 */
export const grievances = pgTable("grievances", {
  id: uuid("id").defaultRandom().primaryKey(),
  trackingCode: text("tracking_code").notNull().unique(),
  citizenName: text("citizen_name").default("Anonymous Citizen").notNull(),
  citizenContact: text("citizen_contact"),
  rawInput: text("raw_input").notNull(),
  languageDetected: text("language_detected"),

  department: departmentEnum("department"),
  wardNumber: text("ward_number"),
  locationLandmark: text("location_landmark"),
  issueSummary: text("issue_summary"),
  urgencyClaimed: text("urgency_claimed"),
  safetyHazards: jsonb("safety_hazards").$type<string[]>().default([]).notNull(),

  status: grievanceStatusEnum("status").default("RECEIVED").notNull(),

  // Accountability metrics produced by Decision 1 & Decision 2
  extractionConfidence: doublePrecision("extraction_confidence"),
  riskScore: integer("risk_score"),
  duplicateScore: doublePrecision("duplicate_score"),
  spamScore: integer("spam_score"),
  duplicateOfId: uuid("duplicate_of_id"),

  // Execution outcome & Permission Audit
  assignedDepartment: departmentEnum("assigned_department"),
  externalTicketId: text("external_ticket_id"),
  permissionChecked: text("permission_checked"),

  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * -----------------------------------------------------------------------------
 * 3. Typed Decisions Audit Table: `decision_logs`
 * -----------------------------------------------------------------------------
 * Directly satisfies the hackathon's "At least 3 typed, inspectable decisions"
 * & "Shows the work" requirement. Every single agent step writes an immutable
 * trace row here with inputs, outputs, confidence, reasoning, and latency.
 */
export const decisionLogs = pgTable("decision_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  grievanceId: uuid("grievance_id")
    .notNull()
    .references(() => grievances.id, { onDelete: "cascade" }),
  stepOrder: integer("step_order").notNull(),
  agentName: text("agent_name").notNull(),
  decisionType: decisionTypeEnum("decision_type").notNull(),
  engineOrModel: text("engine_or_model").notNull(),
  inputSnapshot: jsonb("input_snapshot").$type<Record<string, unknown>>().notNull(),
  outputPayload: jsonb("output_payload").$type<Record<string, unknown>>().notNull(),
  confidence: doublePrecision("confidence"),
  reasoning: text("reasoning").notNull(),
  latencyMs: integer("latency_ms").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * -----------------------------------------------------------------------------
 * 4. Recovery & Undo Table: `action_snapshots`
 * -----------------------------------------------------------------------------
 * Directly satisfies "Recovery or undo mechanism". Before any dispatch or
 * re-route mutates the grievance, we store `previousState` and `newState` so a
 * Human Officer can execute a one-click Rollback / Cancel Dispatch cleanly.
 */
export const actionSnapshots = pgTable("action_snapshots", {
  id: uuid("id").defaultRandom().primaryKey(),
  grievanceId: uuid("grievance_id")
    .notNull()
    .references(() => grievances.id, { onDelete: "cascade" }),
  actionType: actionTypeEnum("action_type").notNull(),
  actor: text("actor").notNull(),
  previousState: jsonb("previous_state").$type<Record<string, unknown>>().notNull(),
  newState: jsonb("new_state").$type<Record<string, unknown>>().notNull(),
  isUndone: boolean("is_undone").default(false).notNull(),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
  undoReason: text("undo_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * -----------------------------------------------------------------------------
 * 5. Human-in-the-Loop Queue: `human_escalations`
 * -----------------------------------------------------------------------------
 * Directly satisfies "Confidence thresholds" & "Human intervention and escalation
 * process". Low-confidence, missing-location, or high-hazard grievances stop here
 * instead of guessing.
 */
export const humanEscalations = pgTable("human_escalations", {
  id: uuid("id").defaultRandom().primaryKey(),
  grievanceId: uuid("grievance_id")
    .notNull()
    .references(() => grievances.id, { onDelete: "cascade" }),
  escalationReason: text("escalation_reason").notNull(),
  triggeredRules: jsonb("triggered_rules").$type<string[]>().notNull(),
  suggestedDepartment: departmentEnum("suggested_department"),
  status: escalationStatusEnum("status").default("OPEN").notNull(),
  reviewerName: text("reviewer_name"),
  reviewerNotes: text("reviewer_notes"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * -----------------------------------------------------------------------------
 * 6. Drizzle Relations (Type-safe joins for inspection UI & APIs)
 * -----------------------------------------------------------------------------
 */
export const grievancesRelations = relations(grievances, ({ many }) => ({
  decisionLogs: many(decisionLogs),
  actionSnapshots: many(actionSnapshots),
  humanEscalations: many(humanEscalations),
}));

export const decisionLogsRelations = relations(decisionLogs, ({ one }) => ({
  grievance: one(grievances, {
    fields: [decisionLogs.grievanceId],
    references: [grievances.id],
  }),
}));

export const actionSnapshotsRelations = relations(actionSnapshots, ({ one }) => ({
  grievance: one(grievances, {
    fields: [actionSnapshots.grievanceId],
    references: [grievances.id],
  }),
}));

export const humanEscalationsRelations = relations(humanEscalations, ({ one }) => ({
  grievance: one(grievances, {
    fields: [humanEscalations.grievanceId],
    references: [grievances.id],
  }),
}));

// Export inferred TypeScript types for reuse across agents, APIs, and UI
export type Grievance = typeof grievances.$inferSelect;
export type NewGrievance = typeof grievances.$inferInsert;
export type DecisionLog = typeof decisionLogs.$inferSelect;
export type NewDecisionLog = typeof decisionLogs.$inferInsert;
export type ActionSnapshot = typeof actionSnapshots.$inferSelect;
export type HumanEscalation = typeof humanEscalations.$inferSelect;
export type GrievanceStatus = (typeof grievanceStatusEnum.enumValues)[number];
export type Department = (typeof departmentEnum.enumValues)[number];
export type DecisionType = (typeof decisionTypeEnum.enumValues)[number];
