import { z } from "zod";
import type {
  ActionSnapshot,
  DecisionLog,
  DecisionType,
  Department,
  Grievance,
  HumanEscalation,
} from "@/db/schema";

/**
 * -----------------------------------------------------------------------------
 * Agent 1 Output Schema: Structured LLM Extraction (Gemini 3.5 Flash-Lite)
 * -----------------------------------------------------------------------------
 * Passed to Gemini via `responseJsonSchema: z.toJSONSchema(intakeExtractionSchema)`
 * so the model is token-constrained to output valid JSON matching this exact contract.
 */
export const departmentValues = [
  "WATER_SUPPLY",
  "ELECTRICITY",
  "ROADS_SANITATION",
  "EMERGENCY_HAZARD",
  "GENERAL_CIVIC",
] as const;

export const intakeExtractionSchema = z.object({
  department: z
    .enum(departmentValues)
    .describe(
      "Primary municipal department responsible: WATER_SUPPLY, ELECTRICITY, ROADS_SANITATION, EMERGENCY_HAZARD (live wires/gas leaks/building collapse/flooding), or GENERAL_CIVIC."
    ),
  wardNumber: z
    .string()
    .nullable()
    .describe(
      "Normalized ward identifier such as 'Ward 14' if explicitly present in text; otherwise null. Never guess a ward number."
    ),
  locationLandmark: z
    .string()
    .nullable()
    .describe(
      "Specific street, chowk, school, transformer, or colony landmark extracted from text; null if missing."
    ),
  issueSummary: z
    .string()
    .min(5)
    .describe("Clear 1-sentence English summary of the citizen complaint."),
  languageDetected: z
    .enum(["Hindi", "Hinglish", "English", "Regional_Mixed", "Unknown"])
    .describe("Detected language or code-mixed style of the raw complaint."),
  urgencyClaimed: z
    .enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"])
    .describe("Urgency level implied or explicitly stated by the citizen."),
  safetyHazards: z
    .array(z.string())
    .describe(
      "List of concrete physical safety hazards mentioned (e.g., 'exposed_live_wire', 'open_manhole', 'sewage_overflow', 'gas_leak'). Empty array if none."
    ),
  missingFields: z
    .array(z.string())
    .describe(
      "Important operational fields missing from the complaint, e.g., 'wardNumber', 'locationLandmark', 'specificIssue'."
    ),
  extractionConfidence: z
    .number()
    .min(0)
    .max(1)
    .describe(
      "Honest confidence score from 0.0 to 1.0. Lower below 0.75 whenever ward/location is ambiguous, text is incoherent, or department is uncertain."
    ),
  llmReasoning: z
    .string()
    .describe(
      "Brief explanation of why this department and confidence score were assigned."
    ),
});

export type IntakeExtractionResult = z.infer<typeof intakeExtractionSchema>;

/**
 * -----------------------------------------------------------------------------
 * Agent 2 Output Contract: Deterministic Duplicate, Spam & Risk Scoring
 * -----------------------------------------------------------------------------
 */
export interface ScoringResult {
  duplicateScore: number;
  matchedGrievanceId: string | null;
  matchedTrackingCode: string | null;
  spamScore: number;
  riskScore: number;
  riskBreakdown: {
    hazardPoints: number;
    urgencyPoints: number;
    locationPenalty: number;
    matchedKeywords: string[];
  };
  reasoning: string;
}

/**
 * -----------------------------------------------------------------------------
 * Agent 3 Output Contract: Deterministic Policy, Permission & Confidence Gate
 * -----------------------------------------------------------------------------
 */
export type PolicyVerdict =
  | "AUTO_DISPATCH"
  | "ESCALATE_HUMAN"
  | "LINK_DUPLICATE"
  | "REJECT_SPAM";

export type PermissionCheckVerdict =
  | "AGENT_AUTO_DISPATCH_ALLOWED"
  | "AGENT_BLOCKED_REQUIRES_OFFICER"
  | "AGENT_BLOCKED_DUPLICATE"
  | "AGENT_BLOCKED_SPAM_FILTER";

export interface PolicyGateResult {
  verdict: PolicyVerdict;
  permissionChecked: PermissionCheckVerdict;
  triggeredRules: string[];
  escalationReason: string | null;
  reasoning: string;
}

/**
 * -----------------------------------------------------------------------------
 * Inspectable Trace & End-to-End Orchestrator Result
 * -----------------------------------------------------------------------------
 */
export interface AgentTraceEntry {
  stepOrder: number;
  agentName: string;
  decisionType: DecisionType;
  engineOrModel: string;
  inputSnapshot: Record<string, unknown>;
  outputPayload: Record<string, unknown>;
  confidence: number | null;
  reasoning: string;
  latencyMs: number;
}

export interface PipelineExecutionResult {
  grievance: Grievance;
  decisionLogs: DecisionLog[];
  actionSnapshots: ActionSnapshot[];
  humanEscalations: HumanEscalation[];
}

export interface CandidateGrievanceForDedup {
  id: string;
  trackingCode: string;
  department: Department | null;
  wardNumber: string | null;
  rawInput: string;
  issueSummary: string | null;
}
