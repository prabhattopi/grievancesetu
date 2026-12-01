import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  decisionLogs,
  grievances,
  humanEscalations,
  type ActionSnapshot,
  type GrievanceStatus,
  type HumanEscalation,
} from "@/db/schema";
import { buildTrackingCode, executeDispatchAction } from "./dispatcher-agent";
import { runIntakeNormalizationAgent, type IntakeAgentOutput } from "./intake-agent";
import { runPolicyAccountabilityAgent, type PolicyThresholds } from "./policy-agent";
import { runTriageScoringAgent } from "./scoring-agent";
import type { PipelineExecutionResult } from "./types";

export interface SubmitGrievanceInput {
  rawInput: string;
  citizenName?: string;
  citizenContact?: string;
}

export interface OrchestratorOptions {
  /**
   * Optional override for Agent 1 (useful for automated failure-mode tests
   * without calling external Gemini API). Defaults to live Gemini 3.5 Flash-Lite.
   */
  intakeRunner?: (rawInput: string) => Promise<IntakeAgentOutput>;
  thresholdOverrides?: Partial<PolicyThresholds>;
}

/**
 * Multi-Agent Pipeline Orchestrator for GrievanceSetu.
 *
 * Execution Flow:
 * 1. Persist initial grievance (`RECEIVED` -> `ANALYZING`).
 * 2. Agent 1 (`LLM_EXTRACTION`): Normalize messy Hindi/Hinglish/English input.
 * 3. Agent 2 (`SCORING_DUPLICATE_RISK`): Score duplicate similarity, spam, & hazard risk.
 * 4. Agent 3 (`RULE_POLICY_GATE`): Enforce permission checks, confidence & risk gates.
 * 5. Persist all 3 typed `decision_logs` rows.
 * 6. Agent 4 (`EXECUTION_AND_RECOVERY`): Either Auto-Dispatch (with snapshot) OR
 *    Escalate to Human Queue OR Link Duplicate OR Reject Spam.
 *
 * @returns Full persisted `PipelineExecutionResult` with all traces & state.
 */
export async function processCitizenGrievance(
  input: SubmitGrievanceInput,
  options?: OrchestratorOptions
): Promise<PipelineExecutionResult> {
  const db = getDb();
  const trackingCode = buildTrackingCode();

  // Step 0: Create initial grievance record (`ANALYZING`)
  const [createdGrievance] = await db
    .insert(grievances)
    .values({
      trackingCode,
      citizenName: input.citizenName?.trim() || "Anonymous Citizen",
      citizenContact: input.citizenContact?.trim() || null,
      rawInput: input.rawInput.trim(),
      status: "ANALYZING",
    })
    .returning();

  // Fetch recent open/dispatched grievances for Agent 2 duplicate detection
  const recentCandidates = await db
    .select({
      id: grievances.id,
      trackingCode: grievances.trackingCode,
      department: grievances.department,
      wardNumber: grievances.wardNumber,
      rawInput: grievances.rawInput,
      issueSummary: grievances.issueSummary,
    })
    .from(grievances)
    .where(
      inArray(grievances.status, [
        "AUTO_DISPATCHED",
        "PENDING_HUMAN_APPROVAL",
      ])
    )
    .orderBy(desc(grievances.createdAt))
    .limit(50);

  // Step 1: Agent 1 — Intake & Normalization (`LLM_EXTRACTION`)
  const intakeRunner = options?.intakeRunner ?? runIntakeNormalizationAgent;
  const { extraction, trace: intakeTrace } = await intakeRunner(input.rawInput);

  // Step 2: Agent 2 — Triage, Duplicate & Risk Scoring (`SCORING_DUPLICATE_RISK`)
  const { scoring, trace: scoringTrace } = runTriageScoringAgent(
    input.rawInput,
    extraction,
    recentCandidates
  );

  // Step 3: Agent 3 — Policy & Accountability Gate (`RULE_POLICY_GATE`)
  const { policy, trace: policyTrace } = runPolicyAccountabilityAgent(
    extraction,
    scoring,
    options?.thresholdOverrides
  );

  // Persist all 3 typed, inspectable decisions in `decision_logs`
  const insertedLogs = await db
    .insert(decisionLogs)
    .values([
      { grievanceId: createdGrievance.id, ...intakeTrace },
      { grievanceId: createdGrievance.id, ...scoringTrace },
      { grievanceId: createdGrievance.id, ...policyTrace },
    ])
    .returning();

  // Update grievance with extracted fields + scores + permission verdict
  const intermediateStatus: GrievanceStatus =
    policy.verdict === "REJECT_SPAM"
      ? "REJECTED_SPAM"
      : policy.verdict === "LINK_DUPLICATE"
        ? "DUPLICATE_LINKED"
        : policy.verdict === "ESCALATE_HUMAN"
          ? "PENDING_HUMAN_APPROVAL"
          : "ANALYZING";

  const [analyzedGrievance] = await db
    .update(grievances)
    .set({
      languageDetected: extraction.languageDetected,
      department: extraction.department,
      wardNumber: extraction.wardNumber,
      locationLandmark: extraction.locationLandmark,
      issueSummary: extraction.issueSummary,
      urgencyClaimed: extraction.urgencyClaimed,
      safetyHazards: extraction.safetyHazards,
      extractionConfidence: extraction.extractionConfidence,
      riskScore: scoring.riskScore,
      duplicateScore: scoring.duplicateScore,
      spamScore: scoring.spamScore,
      duplicateOfId:
        policy.verdict === "LINK_DUPLICATE" ? scoring.matchedGrievanceId : null,
      permissionChecked: policy.permissionChecked,
      status: intermediateStatus,
      updatedAt: new Date(),
    })
    .where(eq(grievances.id, createdGrievance.id))
    .returning();

  // Step 4: Agent 4 — Execute Action OR Open Human Escalation
  let finalGrievance = analyzedGrievance;
  const snapshots: ActionSnapshot[] = [];
  const escalations: HumanEscalation[] = [];

  if (policy.verdict === "AUTO_DISPATCH") {
    const dispatched = await executeDispatchAction({
      grievance: analyzedGrievance,
      targetDepartment: extraction.department,
      actor: "agent:DispatcherAgent",
      actionType: "AUTO_DISPATCH",
    });
    finalGrievance = dispatched.updatedGrievance;
    snapshots.push(dispatched.snapshot);
  } else if (policy.verdict === "ESCALATE_HUMAN") {
    const [escalation] = await db
      .insert(humanEscalations)
      .values({
        grievanceId: analyzedGrievance.id,
        escalationReason:
          policy.escalationReason ?? "Escalated by Policy Accountability Gate.",
        triggeredRules: policy.triggeredRules,
        suggestedDepartment: extraction.department,
        status: "OPEN",
      })
      .returning();
    escalations.push(escalation);
  }

  return {
    grievance: finalGrievance,
    decisionLogs: insertedLogs,
    actionSnapshots: snapshots,
    humanEscalations: escalations,
  };
}
