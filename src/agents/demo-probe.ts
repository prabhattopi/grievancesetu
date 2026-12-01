import { config } from "dotenv";
import { processCitizenGrievance } from "./orchestrator";
import { rollbackGrievanceAction } from "./dispatcher-agent";

config({ path: ".env" });
config({ path: ".env.local", override: true });

/**
 * CLI Smoke Probe for Phase 3 Multi-Agent Pipeline.
 * Tests 3 distinct real-world cases against live Gemini 3.5 Flash-Lite + Neon DB:
 * 1. Clear civic complaint -> AUTO_DISPATCH + Rollback recovery check
 * 2. High-risk live electric wire -> ESCALATE_HUMAN (Permission Gate)
 * 3. Vague complaint missing ward -> ESCALATE_HUMAN (Low Confidence / Fail Honestly)
 *
 * Run with: `npx tsx src/agents/demo-probe.ts`
 */
async function main() {
  console.log("=== Case 1: Clear Hinglish Water Complaint (Expect AUTO_DISPATCH) ===");
  const case1 = await processCitizenGrievance({
    citizenName: "Ramesh Verma",
    rawInput:
      "Ward 14 mein Ram Mandir chowk ke paas 3 din se main drinking water pipe phat gaya hai, bahut ganda paani sadak par beh raha hai.",
  });
  console.log("Tracking:", case1.grievance.trackingCode, "| Status:", case1.grievance.status);
  console.log("Ticket:", case1.grievance.externalTicketId, "| Dept:", case1.grievance.assignedDepartment);
  console.log("Decision Types:", case1.decisionLogs.map((d) => `${d.stepOrder}:${d.decisionType}`).join(" -> "));

  console.log("\n=== Case 1b: Testing One-Click Rollback Recovery ===");
  const rolledBack = await rollbackGrievanceAction({
    grievanceId: case1.grievance.id,
    undoReason: "Phase 3 probe verification: testing state restoration",
    actor: "cli:demo-probe",
  });
  console.log("After Rollback Status:", rolledBack.updatedGrievance.status, "| Ticket:", rolledBack.updatedGrievance.externalTicketId);

  console.log("\n=== Case 2: Live Wire Hazard (Expect ESCALATE_HUMAN via Permission Gate) ===");
  const case2 = await processCitizenGrievance({
    citizenName: "Sunita Devi",
    rawInput:
      "Ward 9 Govt School gate ke bahar bijli ka live taar toot kar paani mein gira hai, sparking ho rahi hai urgent help!",
  });
  console.log("Tracking:", case2.grievance.trackingCode, "| Status:", case2.grievance.status);
  console.log("Risk Score:", case2.grievance.riskScore, "| Permission:", case2.grievance.permissionChecked);
  console.log("Escalation:", case2.humanEscalations[0]?.escalationReason);

  console.log("\n=== Case 3: Ambiguous Input (Expect ESCALATE_HUMAN / Fail Honestly) ===");
  const case3 = await processCitizenGrievance({
    rawInput: "Bhaiya yahan bahut dikkat hai kal se kuch theek nahi chal raha jaldi dekho.",
  });
  console.log("Tracking:", case3.grievance.trackingCode, "| Status:", case3.grievance.status);
  console.log("Confidence:", case3.grievance.extractionConfidence, "| Escalation:", case3.humanEscalations[0]?.escalationReason);
}

main().catch((err) => {
  console.error("Phase 3 probe failed:", err);
  process.exit(1);
});
