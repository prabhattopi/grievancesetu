import {
  type AgentTraceEntry,
  type CandidateGrievanceForDedup,
  type IntakeExtractionResult,
  type ScoringResult,
} from "./types";

const STOPWORDS = new Set([
  "the", "is", "in", "at", "of", "and", "or", "to", "a", "an", "for", "on", "near",
  "hai", "hain", "ka", "ki", "ke", "ko", "me", "mein", "se", "par", "pe", "bhi",
  "aur", "kya", "karo", "jaldi", "bhaiya", "sir", "please", "pls", "din", "days",
  "bahut", "zyada", "aa", "raha", "rahi", "ho", "gaya", "gayi", "ward",
]);

const CRITICAL_HAZARD_RULES: Array<{ pattern: RegExp; points: number; label: string }> = [
  { pattern: /(live wire|bijli ka taar|current aa raha|electric shock|electrocution)/i, points: 55, label: "live_electric_hazard" },
  { pattern: /(transformer|sparking|short circuit|aag|fire|blast)/i, points: 45, label: "electrical_fire_risk" },
  { pattern: /(gas leak|cylinder leak|chemical smell)/i, points: 60, label: "gas_leak_hazard" },
  { pattern: /(collapse|girne wala|building crack|bridge crack|wall fell)/i, points: 55, label: "structural_collapse" },
  { pattern: /(open manhole|khula manhole|gutter open|gaddha deep)/i, points: 40, label: "open_manhole_hazard" },
  { pattern: /(school|hospital|clinic|anganwadi|bacche|children)/i, points: 20, label: "vulnerable_zone_proximity" },
  { pattern: /(sewage|ganda paani|contaminated|dirty water|naala overflow|pipeline burst|paani nahi)/i, points: 25, label: "public_health_sanitation" },
  { pattern: /(flood|waterlogging|jal bharav|road blocked|traffic jam)/i, points: 20, label: "mobility_flood_impact" },
];

const URGENCY_POINTS: Record<IntakeExtractionResult["urgencyClaimed"], number> = {
  LOW: 0,
  MEDIUM: 10,
  HIGH: 20,
  CRITICAL: 30,
};

const CIVIC_SIGNAL_PATTERN =
  /(paani|water|pipe|bijli|light|wire|taar|transformer|road|sadak|pothole|gaddha|naala|drain|sewage|kachra|garbage|manhole|leak|current|ward|street|gali|colony|chowk|hospital|school|supply|meter|pole|sanitation|cleaning)/i;

/**
 * Normalizes text into informative tokens (removing common English & Hinglish stopwords).
 *
 * @param text - Input text to tokenize.
 * @returns Set of meaningful normalized tokens.
 */
export function tokenizeForSimilarity(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
  return new Set(cleaned);
}

/**
 * Computes Jaccard similarity (0.0 - 1.0) between two texts using informative tokens.
 *
 * @returns Similarity ratio between `0` (completely different) and `1` (identical tokens).
 */
export function computeJaccardSimilarity(a: string, b: string): number {
  const tokensA = tokenizeForSimilarity(a);
  const tokensB = tokenizeForSimilarity(b);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : Number((intersection / union).toFixed(3));
}

/**
 * Computes deterministic spam/gibberish risk (0 - 100) using structural heuristics.
 */
export function computeSpamScore(
  rawInput: string,
  extraction: IntakeExtractionResult
): number {
  let score = 0;
  const trimmed = rawInput.trim();

  if (trimmed.length < 12) score += 45;
  if (/(.)\1{4,}/.test(trimmed)) score += 35; // repeated chars like "aaaaaa"
  if (/(http:\/\/|https:\/\/|buy now|lottery|winner|crypto|whatsapp me for prize)/i.test(trimmed)) {
    score += 65;
  }

  const alphaRatio = (trimmed.match(/[a-zA-Z]/g)?.length ?? 0) / Math.max(trimmed.length, 1);
  if (alphaRatio < 0.35) score += 30;

  if (!CIVIC_SIGNAL_PATTERN.test(trimmed) && extraction.extractionConfidence < 0.45) {
    score += 40;
  }

  return Math.min(100, score);
}

/**
 * Agent 2 — Triage, Duplicate & Risk Scoring Agent (Decision Type 2: `SCORING_DUPLICATE_RISK`).
 *
 * Why use a deterministic scoring engine instead of asking the LLM for scores?
 * Duplicate matching against database records and weighted safety risk scoring
 * must be reproducible, mathematically auditable, and free from LLM hallucinations.
 *
 * @param rawInput - Raw complaint text.
 * @param extraction - Structured output from Agent 1 (`IntakeNormalizationAgent`).
 * @param recentCandidates - Existing open grievances fetched from Neon Postgres for dedup.
 * @returns Deterministic `ScoringResult` + inspectable `SCORING_DUPLICATE_RISK` trace.
 */
export function runTriageScoringAgent(
  rawInput: string,
  extraction: IntakeExtractionResult,
  recentCandidates: CandidateGrievanceForDedup[]
): { scoring: ScoringResult; trace: AgentTraceEntry } {
  const startedAt = Date.now();

  // 1. Duplicate Detection against existing grievances
  let bestDuplicateScore = 0;
  let matchedGrievanceId: string | null = null;
  let matchedTrackingCode: string | null = null;

  const currentComparisonText = `${extraction.wardNumber ?? ""} ${extraction.locationLandmark ?? ""} ${extraction.issueSummary} ${rawInput}`;

  for (const candidate of recentCandidates) {
    const sameDept = candidate.department === extraction.department;
    const sameWard =
      Boolean(candidate.wardNumber) &&
      Boolean(extraction.wardNumber) &&
      candidate.wardNumber?.toLowerCase() === extraction.wardNumber?.toLowerCase();

    const candidateText = `${candidate.wardNumber ?? ""} ${candidate.issueSummary ?? ""} ${candidate.rawInput}`;
    let sim = computeJaccardSimilarity(currentComparisonText, candidateText);

    // Slight boost only if same department AND same ward both match
    if (sameDept && sameWard) {
      sim = Math.min(1, Number((sim + 0.12).toFixed(3)));
    } else if (!sameDept) {
      sim = Number((sim * 0.6).toFixed(3));
    }

    if (sim > bestDuplicateScore) {
      bestDuplicateScore = sim;
      matchedGrievanceId = candidate.id;
      matchedTrackingCode = candidate.trackingCode;
    }
  }

  // 2. Spam / Abuse Score
  const spamScore = computeSpamScore(rawInput, extraction);

  // 3. Weighted Hazard & Risk Matrix
  const combinedRiskText = `${rawInput} ${extraction.issueSummary} ${extraction.safetyHazards.join(" ")}`;
  let hazardPoints = 0;
  const matchedKeywords: string[] = [];

  for (const rule of CRITICAL_HAZARD_RULES) {
    if (rule.pattern.test(combinedRiskText)) {
      hazardPoints += rule.points;
      matchedKeywords.push(rule.label);
    }
  }
  // Also factor LLM-identified safety hazards if keyword regex didn't already catch them
  if (extraction.safetyHazards.length > 0 && hazardPoints === 0) {
    hazardPoints += Math.min(40, extraction.safetyHazards.length * 20);
    matchedKeywords.push(...extraction.safetyHazards);
  }

  const urgencyPoints = URGENCY_POINTS[extraction.urgencyClaimed];
  const locationPenalty =
    !extraction.wardNumber && !extraction.locationLandmark ? 10 : 0;

  const riskScore = Math.min(100, hazardPoints + urgencyPoints + locationPenalty);

  const reasoningParts = [
    `Hazard points=${hazardPoints} (${matchedKeywords.join(", ") || "none"})`,
    `Urgency points=${urgencyPoints} (${extraction.urgencyClaimed})`,
    `Location penalty=${locationPenalty}`,
    `Max duplicate similarity=${bestDuplicateScore}${matchedTrackingCode ? ` vs ${matchedTrackingCode}` : ""}`,
    `Spam score=${spamScore}/100`,
  ];

  const scoring: ScoringResult = {
    duplicateScore: bestDuplicateScore,
    matchedGrievanceId: bestDuplicateScore > 0 ? matchedGrievanceId : null,
    matchedTrackingCode: bestDuplicateScore > 0 ? matchedTrackingCode : null,
    spamScore,
    riskScore,
    riskBreakdown: {
      hazardPoints,
      urgencyPoints,
      locationPenalty,
      matchedKeywords,
    },
    reasoning: reasoningParts.join(" | "),
  };

  const trace: AgentTraceEntry = {
    stepOrder: 2,
    agentName: "TriageScoringAgent",
    decisionType: "SCORING_DUPLICATE_RISK",
    engineOrModel: "jaccard-token-dedup-and-hazard-matrix-v1",
    inputSnapshot: {
      department: extraction.department,
      wardNumber: extraction.wardNumber,
      candidatesCompared: recentCandidates.length,
    },
    outputPayload: scoring as unknown as Record<string, unknown>,
    confidence: Number((1 - Math.abs(0.5 - bestDuplicateScore) * 0.2).toFixed(2)),
    reasoning: scoring.reasoning,
    latencyMs: Date.now() - startedAt,
  };

  return { scoring, trace };
}
