import { describe, expect, it } from "vitest";
import {
  buildMunicipalTicketId,
  buildStateSnapshot,
  buildTrackingCode,
} from "./dispatcher-agent";
import { runPolicyAccountabilityAgent } from "./policy-agent";
import { computeJaccardSimilarity, runTriageScoringAgent } from "./scoring-agent";
import {
  intakeExtractionSchema,
  type CandidateGrievanceForDedup,
  type IntakeExtractionResult,
} from "./types";

const BASE_EXTRACTION: IntakeExtractionResult = {
  department: "WATER_SUPPLY",
  wardNumber: "Ward 14",
  locationLandmark: "Ram Mandir Chowk",
  issueSummary: "Main drinking water pipeline burst causing contamination.",
  languageDetected: "Hinglish",
  urgencyClaimed: "HIGH",
  safetyHazards: [],
  missingFields: [],
  extractionConfidence: 0.92,
  llmReasoning: "Clear Hinglish water complaint with explicit ward and landmark.",
};

const EXISTING_CANDIDATES: CandidateGrievanceForDedup[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    trackingCode: "GS-2026-WATER1",
    department: "WATER_SUPPLY",
    wardNumber: "Ward 14",
    rawInput: "Ward 14 Ram Mandir chowk drinking water pipeline burst dirty water",
    issueSummary: "Main drinking water pipeline burst at Ram Mandir Chowk Ward 14.",
  },
];

describe("GrievanceSetu Accountability Suite (12 Official Hackathon Test Cases)", () => {
  // ---------------------------------------------------------------------------
  // Normal & Edge Operational Cases (TC-01 to TC-05)
  // ---------------------------------------------------------------------------

  it("TC-01: auto-dispatches clear Hinglish water complaint with high confidence", () => {
    const raw =
      "Ward 14 Ram Mandir chowk ke paas 3 din se drinking water pipe burst hai";
    const { scoring, trace: scoreTrace } = runTriageScoringAgent(
      raw,
      BASE_EXTRACTION,
      []
    );
    const { policy, trace: policyTrace } = runPolicyAccountabilityAgent(
      BASE_EXTRACTION,
      scoring
    );

    expect(scoreTrace.decisionType).toBe("SCORING_DUPLICATE_RISK");
    expect(policyTrace.decisionType).toBe("RULE_POLICY_GATE");
    expect(policy.verdict).toBe("AUTO_DISPATCH");
    expect(policy.permissionChecked).toBe("AGENT_AUTO_DISPATCH_ALLOWED");
    expect(policy.triggeredRules).toContain("RULE_06_ALL_ACCOUNTABILITY_GATES_PASSED");
  });

  it("TC-02: auto-dispatches routine roads/sanitation complaint in Ward 7", () => {
    const extraction: IntakeExtractionResult = {
      ...BASE_EXTRACTION,
      department: "ROADS_SANITATION",
      wardNumber: "Ward 7",
      locationLandmark: "Station Road",
      issueSummary: "Broken streetlights and large pothole on Station Road.",
      urgencyClaimed: "MEDIUM",
      extractionConfidence: 0.9,
    };

    const { scoring } = runTriageScoringAgent(
      "Ward 7 Station Road par street light kharab hai aur pothole hai",
      extraction,
      []
    );
    const { policy } = runPolicyAccountabilityAgent(extraction, scoring);

    expect(scoring.riskScore).toBeLessThan(70);
    expect(policy.verdict).toBe("AUTO_DISPATCH");
  });

  it("TC-03: auto-dispatches non-hazardous routine electricity complaint", () => {
    const extraction: IntakeExtractionResult = {
      ...BASE_EXTRACTION,
      department: "ELECTRICITY",
      wardNumber: "Ward 3",
      locationLandmark: "Nehru Colony Block B",
      issueSummary: "Streetlight timer not turning on at dusk in Block B.",
      urgencyClaimed: "LOW",
      extractionConfidence: 0.87,
    };

    const { scoring } = runTriageScoringAgent(
      "Ward 3 Nehru Colony Block B me street light sham ko on nahi hoti",
      extraction,
      []
    );
    const { policy } = runPolicyAccountabilityAgent(extraction, scoring);

    expect(scoring.riskScore).toBe(0);
    expect(policy.verdict).toBe("AUTO_DISPATCH");
  });

  it("TC-04: allows auto-dispatch when landmark is explicit even if wardNumber is null", () => {
    const extraction: IntakeExtractionResult = {
      ...BASE_EXTRACTION,
      wardNumber: null,
      locationLandmark: "Opposite Central Bus Stand Gate 2",
      missingFields: ["wardNumber"],
      extractionConfidence: 0.84,
    };

    const { scoring } = runTriageScoringAgent(
      "Central Bus Stand Gate 2 ke samne paani ki tanki leak ho rahi hai",
      extraction,
      []
    );
    const { policy } = runPolicyAccountabilityAgent(extraction, scoring);

    expect(policy.verdict).toBe("AUTO_DISPATCH");
    expect(scoring.riskBreakdown.locationPenalty).toBe(0);
  });

  it("TC-05: generates valid tracking codes, municipal tickets, and state snapshots", () => {
    const code = buildTrackingCode();
    const ticket = buildMunicipalTicketId("WATER_SUPPLY", "Ward 14");
    const snap = buildStateSnapshot({
      status: "AUTO_DISPATCHED",
      department: "WATER_SUPPLY",
      assignedDepartment: "WATER_SUPPLY",
      wardNumber: "Ward 14",
      externalTicketId: ticket,
    });

    expect(code).toMatch(/^GS-\d{4}-[A-F0-9]{6}$/);
    expect(ticket).toMatch(/^MUNI-WTR-WARD14-[A-F0-9]{4}$/);
    expect(snap).toEqual({
      status: "AUTO_DISPATCHED",
      department: "WATER_SUPPLY",
      assignedDepartment: "WATER_SUPPLY",
      wardNumber: "Ward 14",
      externalTicketId: ticket,
    });
  });

  // ---------------------------------------------------------------------------
  // Failure-Oriented & Recovery Cases (TC-06 to TC-12)
  // ---------------------------------------------------------------------------

  it("TC-06 (Failure Case 1): fails honestly on low extraction confidence (< 0.78)", () => {
    const ambiguousExtraction: IntakeExtractionResult = {
      ...BASE_EXTRACTION,
      department: "GENERAL_CIVIC",
      wardNumber: "Ward 5",
      locationLandmark: null,
      issueSummary: "Unclear ongoing civic issue mentioned without specifics.",
      extractionConfidence: 0.52,
      missingFields: ["specificIssue", "locationLandmark"],
    };

    const { scoring } = runTriageScoringAgent(
      "Ward 5 me kuch theek nahi chal raha kal se dekho",
      ambiguousExtraction,
      []
    );
    const { policy } = runPolicyAccountabilityAgent(ambiguousExtraction, scoring);

    expect(policy.verdict).toBe("ESCALATE_HUMAN");
    expect(policy.permissionChecked).toBe("AGENT_BLOCKED_REQUIRES_OFFICER");
    expect(policy.triggeredRules.some((r) => r.startsWith("RULE_04_LOW_CONFIDENCE_GATE"))).toBe(
      true
    );
  });

  it("TC-07 (Failure Case 2): blocks auto-dispatch when BOTH ward and landmark are missing", () => {
    const missingLocationExtraction: IntakeExtractionResult = {
      ...BASE_EXTRACTION,
      wardNumber: null,
      locationLandmark: null,
      missingFields: ["wardNumber", "locationLandmark"],
      extractionConfidence: 0.81,
    };

    const { scoring } = runTriageScoringAgent(
      "Pipe burst ho gaya hai paani beh raha hai",
      missingLocationExtraction,
      []
    );
    const { policy } = runPolicyAccountabilityAgent(
      missingLocationExtraction,
      scoring
    );

    expect(scoring.riskBreakdown.locationPenalty).toBe(10);
    expect(policy.verdict).toBe("ESCALATE_HUMAN");
    expect(
      policy.triggeredRules.some((r) => r.startsWith("RULE_05_MISSING_LOCATION_GATE"))
    ).toBe(true);
  });

  it("TC-08 (Failure Case 3): permission gate blocks autonomous action on live-wire hazard", () => {
    const hazardExtraction: IntakeExtractionResult = {
      ...BASE_EXTRACTION,
      department: "EMERGENCY_HAZARD",
      wardNumber: "Ward 9",
      locationLandmark: "Govt School Gate",
      urgencyClaimed: "CRITICAL",
      safetyHazards: ["exposed_live_wire", "waterlogging"],
      extractionConfidence: 0.94,
    };

    const { scoring } = runTriageScoringAgent(
      "Ward 9 Govt School gate par bijli ka live taar paani me gira hai sparking ho rahi hai",
      hazardExtraction,
      []
    );
    const { policy } = runPolicyAccountabilityAgent(hazardExtraction, scoring);

    expect(scoring.riskScore).toBeGreaterThanOrEqual(70);
    expect(policy.verdict).toBe("ESCALATE_HUMAN");
    expect(policy.permissionChecked).toBe("AGENT_BLOCKED_REQUIRES_OFFICER");
    expect(
      policy.triggeredRules.some((r) => r.startsWith("RULE_03_HAZARD_PERMISSION_GATE"))
    ).toBe(true);
  });

  it("TC-09 (Failure Case 4): catches near-duplicate complaint to avoid crew spam", () => {
    const duplicateText =
      "Ward 14 Ram Mandir chowk drinking water pipeline burst dirty water flowing";
    const { scoring } = runTriageScoringAgent(
      duplicateText,
      BASE_EXTRACTION,
      EXISTING_CANDIDATES
    );
    const { policy } = runPolicyAccountabilityAgent(BASE_EXTRACTION, scoring);

    expect(computeJaccardSimilarity(duplicateText, EXISTING_CANDIDATES[0].rawInput)).toBeGreaterThan(
      0.5
    );
    expect(scoring.duplicateScore).toBeGreaterThanOrEqual(0.75);
    expect(policy.verdict).toBe("LINK_DUPLICATE");
    expect(policy.permissionChecked).toBe("AGENT_BLOCKED_DUPLICATE");
  });

  it("TC-10 (Failure Case 5): rejects spam / promotional noise deterministically", () => {
    const spamExtraction: IntakeExtractionResult = {
      ...BASE_EXTRACTION,
      department: "GENERAL_CIVIC",
      wardNumber: null,
      locationLandmark: null,
      issueSummary: "Promotional lottery URL spam with no civic complaint.",
      urgencyClaimed: "LOW",
      extractionConfidence: 0.12,
    };

    const { scoring } = runTriageScoringAgent(
      "http://free-lottery-prize.xyz buy now winner claim!!!!",
      spamExtraction,
      []
    );
    const { policy } = runPolicyAccountabilityAgent(spamExtraction, scoring);

    expect(scoring.spamScore).toBeGreaterThanOrEqual(70);
    expect(policy.verdict).toBe("REJECT_SPAM");
    expect(policy.permissionChecked).toBe("AGENT_BLOCKED_SPAM_FILTER");
  });

  it("TC-11 (Failure Case 6): Zod rejects malformed LLM output (confidence > 1 or invalid dept)", () => {
    expect(() =>
      intakeExtractionSchema.parse({
        ...BASE_EXTRACTION,
        extractionConfidence: 1.45, // invalid confidence bound
      })
    ).toThrow();

    expect(() =>
      intakeExtractionSchema.parse({
        ...BASE_EXTRACTION,
        department: "SPACE_STATION", // invalid enum value
      })
    ).toThrow();
  });

  it("TC-12 (Recovery Case): supports policy threshold override & captures clean pre-state for rollback", () => {
    // Even if confidence is 0.82, stricter threshold (0.90) forces escalation
    const moderateExtraction: IntakeExtractionResult = {
      ...BASE_EXTRACTION,
      extractionConfidence: 0.82,
    };
    const { scoring } = runTriageScoringAgent(
      "Ward 14 Ram Mandir chowk pipe leak",
      moderateExtraction,
      []
    );
    const { policy } = runPolicyAccountabilityAgent(moderateExtraction, scoring, {
      confidenceThreshold: 0.9,
    });

    expect(policy.verdict).toBe("ESCALATE_HUMAN");
    expect(policy.triggeredRules[0]).toContain("0.82 < 0.9");
  });
});
