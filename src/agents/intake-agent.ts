import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import {
  intakeExtractionSchema,
  type AgentTraceEntry,
  type IntakeExtractionResult,
} from "./types";

const INTAKE_SYSTEM_INSTRUCTION = `You are Agent 1 (Intake & Normalization Agent) for GrievanceSetu, an accountable Indian municipal civic-grievance router.

Your job is to convert messy citizen complaints (Hindi, Hinglish, English, or mixed) into a clean, honest JSON extraction.

Strict Accountability Rules:
1. NEVER hallucinate a wardNumber or locationLandmark. If the citizen did not state one, return null and add "wardNumber" / "locationLandmark" to missingFields.
2. Be brutally honest with extractionConfidence (0.0 to 1.0):
   - 0.85 - 0.98: Clear civic issue + clear department + specific ward or landmark.
   - 0.55 - 0.77: Real issue, but ward/location is vague, or multiple departments overlap, or slang is ambiguous.
   - 0.00 - 0.54: Gibberish, non-civic chatter, empty complaint, or impossible to route safely.
3. Classify life-safety hazards (live electric wire, transformer sparking, gas leak, building collapse, open deep manhole near school/hospital) under EMERGENCY_HAZARD and list specific hazard tags in safetyHazards.`;

export interface IntakeAgentOutput {
  extraction: IntakeExtractionResult;
  trace: AgentTraceEntry;
}

/**
 * Agent 1 — Intake & Normalization Agent (Decision Type 1: `LLM_EXTRACTION`).
 *
 * Why use an LLM here instead of regex/rules?
 * Indian civic grievances arrive in unstructured Hinglish/Hindi/English
 * ("Ward 14 me 3 din se ganda paani aa raha hai bhaiya"). Natural language
 * understanding is essential to normalize semantics without brittle regexes.
 *
 * @param rawInput - Raw unstructured complaint text submitted by a citizen.
 * @returns Structured extraction validated by Zod + inspectable `LLM_EXTRACTION` trace.
 * @throws Error if `GEMINI_API_KEY` is unconfigured or Gemini returns invalid JSON.
 */
export async function runIntakeNormalizationAgent(
  rawInput: string
): Promise<IntakeAgentOutput> {
  const startedAt = Date.now();
  const env = getEnv();

  if (!env.GEMINI_API_KEY || env.GEMINI_API_KEY.includes("YOUR_FREE_GEMINI_API_KEY")) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add your free Gemini API key in .env to run Agent 1."
    );
  }

  const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

  const response = await ai.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: `Analyze this raw citizen grievance and extract structured fields:\n\n"""${rawInput}"""`,
    config: {
      systemInstruction: INTAKE_SYSTEM_INSTRUCTION,
      temperature: 0.1,
      responseMimeType: "application/json",
      responseJsonSchema: z.toJSONSchema(intakeExtractionSchema),
    },
  });

  if (!response.text) {
    throw new Error("Gemini returned an empty response during Intake extraction.");
  }

  const parsedJson = JSON.parse(response.text) as unknown;
  const extraction = intakeExtractionSchema.parse(parsedJson);
  const latencyMs = Date.now() - startedAt;

  const trace: AgentTraceEntry = {
    stepOrder: 1,
    agentName: "IntakeNormalizationAgent",
    decisionType: "LLM_EXTRACTION",
    engineOrModel: env.GEMINI_MODEL,
    inputSnapshot: { rawInputLength: rawInput.length, rawInputPreview: rawInput.slice(0, 240) },
    outputPayload: extraction as unknown as Record<string, unknown>,
    confidence: extraction.extractionConfidence,
    reasoning: extraction.llmReasoning,
    latencyMs,
  };

  return { extraction, trace };
}
