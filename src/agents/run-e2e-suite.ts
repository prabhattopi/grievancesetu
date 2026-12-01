import { config } from "dotenv";
import { processCitizenGrievance } from "./orchestrator";
import { rollbackGrievanceAction } from "./dispatcher-agent";

config({ path: ".env" });
config({ path: ".env.local", override: true });

interface E2ECase {
  id: string;
  label: string;
  rawInput: string;
  expectedStatus: string;
}

const E2E_CASES: E2ECase[] = [
  {
    id: "E2E-01",
    label: "Clear Hinglish Water Pipe Burst",
    rawInput:
      "Ward 14 Ram Mandir chowk par 3 din se drinking water pipe burst hai aur ganda paani beh raha hai",
    expectedStatus: "AUTO_DISPATCHED",
  },
  {
    id: "E2E-02",
    label: "Duplicate of E2E-01",
    rawInput:
      "Ward 14 Ram Mandir chowk par drinking water pipe burst hai aur ganda paani beh raha hai",
    expectedStatus: "DUPLICATE_LINKED",
  },
  {
    id: "E2E-03",
    label: "Live Electric Wire Near School (Permission Block)",
    rawInput:
      "Ward 9 Govt School gate par bijli ka live taar toot kar paani mein gira hai sparking ho rahi hai",
    expectedStatus: "PENDING_HUMAN_APPROVAL",
  },
  {
    id: "E2E-04",
    label: "Vague Ambiguous Input (Fail Honestly)",
    rawInput: "Bhaiya kal se yahan bahut dikkat hai jaldi kuch karo",
    expectedStatus: "PENDING_HUMAN_APPROVAL",
  },
  {
    id: "E2E-05",
    label: "Promotional Spam Attack",
    rawInput: "https://win-lottery-cash.xyz buy now claim prize!!!!!!",
    expectedStatus: "REJECTED_SPAM",
  },
];

/**
 * Live E2E Verification Runner against Gemini 3.5 Flash-Lite + Neon Postgres.
 * Also demonstrates recovery from a mistaken auto-dispatch via one-click rollback.
 *
 * Run with: `npx tsx src/agents/run-e2e-suite.ts`
 */
async function main() {
  const results: Array<{
    id: string;
    label: string;
    expected: string;
    actual: string;
    tracking: string;
    pass: boolean;
  }> = [];

  let firstDispatchedId: string | null = null;

  for (const tc of E2E_CASES) {
    const res = await processCitizenGrievance({ rawInput: tc.rawInput });
    if (tc.id === "E2E-01") {
      firstDispatchedId = res.grievance.id;
    }
    results.push({
      id: tc.id,
      label: tc.label,
      expected: tc.expectedStatus,
      actual: res.grievance.status,
      tracking: res.grievance.trackingCode,
      pass: res.grievance.status === tc.expectedStatus,
    });
  }

  console.table(results);

  if (firstDispatchedId) {
    const rolled = await rollbackGrievanceAction({
      grievanceId: firstDispatchedId,
      undoReason: "E2E suite recovery test: wrong department corrected to ROADS_SANITATION",
      rerouteDepartment: "ROADS_SANITATION",
    });
    console.log(
      `Rollback & Re-route verified for ${rolled.updatedGrievance.trackingCode}: new dept=${rolled.updatedGrievance.assignedDepartment}, undone snapshot=${rolled.undoneSnapshot.isUndone}`
    );
  }
}

main().catch((err) => {
  console.error("E2E suite failed:", err);
  process.exit(1);
});
