import { getEnv } from "@/lib/env";
import {
  type AgentTraceEntry,
  type IntakeExtractionResult,
  type PolicyGateResult,
  type ScoringResult,
} from "./types";

export interface PolicyThresholds {
  confidenceThreshold: number;
  duplicateThreshold: number;
  highRiskThreshold: number;
}

/**
 * Agent 3 — Policy & Accountability Gatekeeper Agent (Decision Type 3: `RULE_POLICY_GATE`).
 *
 * Why deterministic rules instead of an LLM?
 * Permission checks, confidence cutoffs, and safety escalations are hard municipal
 * accountability contracts. They must NEVER be left to probabilistic LLM judgment.
 *
 * @param extraction - Structured fields + confidence from Agent 1.
 * @param scoring - Duplicate, spam, and risk scores from Agent 2.
 * @param thresholdOverrides - Optional thresholds (defaults to `.env` policy values).
 * @returns Policy verdict, permission check status, triggered rules, and inspectable trace.
 */
export function runPolicyAccountabilityAgent(
  extraction: IntakeExtractionResult,
  scoring: ScoringResult,
  thresholdOverrides?: Partial<PolicyThresholds>
): { policy: PolicyGateResult; trace: AgentTraceEntry } {
  const startedAt = Date.now();
  const env = getEnv();

  const thresholds: PolicyThresholds = {
    confidenceThreshold:
      thresholdOverrides?.confidenceThreshold ?? env.CONFIDENCE_THRESHOLD,
    duplicateThreshold:
      thresholdOverrides?.duplicateThreshold ?? env.DUPLICATE_SIMILARITY_THRESHOLD,
    highRiskThreshold:
      thresholdOverrides?.highRiskThreshold ?? env.HIGH_RISK_THRESHOLD,
  };

  const triggeredRules: string[] = [];
  let verdict: PolicyGateResult["verdict"] = "AUTO_DISPATCH";
  let permissionChecked: PolicyGateResult["permissionChecked"] =
    "AGENT_AUTO_DISPATCH_ALLOWED";
  let escalationReason: string | null = null;

  // Rule 1: Spam / Non-civic Noise Gate
  if (scoring.spamScore >= 70) {
    triggeredRules.push("RULE_01_SPAM_BLOCK (spamScore >= 70)");
    verdict = "REJECT_SPAM";
    permissionChecked = "AGENT_BLOCKED_SPAM_FILTER";
    escalationReason = `Rejected automatically: Spam/noise score ${scoring.spamScore}/100 exceeded safe civic threshold.`;
  }
  // Rule 2: Duplicate Grievance Gate
  else if (
    scoring.duplicateScore >= thresholds.duplicateThreshold &&
    scoring.matchedGrievanceId
  ) {
    triggeredRules.push(
      `RULE_02_DUPLICATE_LINK (similarity ${scoring.duplicateScore} >= ${thresholds.duplicateThreshold})`
    );
    verdict = "LINK_DUPLICATE";
    permissionChecked = "AGENT_BLOCKED_DUPLICATE";
    escalationReason = `Linked as duplicate of ${scoring.matchedTrackingCode ?? scoring.matchedGrievanceId} (similarity ${(scoring.duplicateScore * 100).toFixed(0)}%).`;
  } else {
    // Rules 3, 4, 5 can combine so the UI & Human Officer see ALL reasons why auto-action paused
    if (
      extraction.department === "EMERGENCY_HAZARD" ||
      scoring.riskScore >= thresholds.highRiskThreshold
    ) {
      triggeredRules.push(
        `RULE_03_HAZARD_PERMISSION_GATE (dept=${extraction.department}, risk=${scoring.riskScore} >= ${thresholds.highRiskThreshold})`
      );
      permissionChecked = "AGENT_BLOCKED_REQUIRES_OFFICER";
    }

    if (extraction.extractionConfidence < thresholds.confidenceThreshold) {
      triggeredRules.push(
        `RULE_04_LOW_CONFIDENCE_GATE (confidence=${extraction.extractionConfidence} < ${thresholds.confidenceThreshold})`
      );
    }

    if (!extraction.wardNumber && !extraction.locationLandmark) {
      triggeredRules.push(
        "RULE_05_MISSING_LOCATION_GATE (both wardNumber and locationLandmark missing)"
      );
    }

    if (triggeredRules.length > 0) {
      verdict = "ESCALATE_HUMAN";
      if (permissionChecked === "AGENT_AUTO_DISPATCH_ALLOWED") {
        permissionChecked = "AGENT_BLOCKED_REQUIRES_OFFICER";
      }
      escalationReason = `Autonomous dispatch paused for Municipal Officer review. Triggered: ${triggeredRules.join("; ")}`;
    } else {
      triggeredRules.push("RULE_06_ALL_ACCOUNTABILITY_GATES_PASSED");
      verdict = "AUTO_DISPATCH";
      permissionChecked = "AGENT_AUTO_DISPATCH_ALLOWED";
    }
  }

  const reasoning =
    verdict === "AUTO_DISPATCH"
      ? `All safety, permission, and confidence thresholds satisfied (confidence=${extraction.extractionConfidence}, risk=${scoring.riskScore}). Approved for autonomous dispatch.`
      : escalationReason ?? "Policy gate triggered.";

  const policy: PolicyGateResult = {
    verdict,
    permissionChecked,
    triggeredRules,
    escalationReason,
    reasoning,
  };

  const trace: AgentTraceEntry = {
    stepOrder: 3,
    agentName: "PolicyAccountabilityAgent",
    decisionType: "RULE_POLICY_GATE",
    engineOrModel: "municipal-policy-rules-v1",
    inputSnapshot: {
      extractionConfidence: extraction.extractionConfidence,
      riskScore: scoring.riskScore,
      duplicateScore: scoring.duplicateScore,
      spamScore: scoring.spamScore,
      thresholds,
    },
    outputPayload: policy as unknown as Record<string, unknown>,
    confidence: 1.0, // Deterministic rule evaluation is 100% certain
    reasoning,
    latencyMs: Date.now() - startedAt,
  };

  return { policy, trace };
}
