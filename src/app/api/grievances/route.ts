import { asc, desc } from "drizzle-orm";
import { z } from "zod";
import { processCitizenGrievance } from "@/agents/orchestrator";
import { getDb } from "@/db";
import { actionSnapshots, decisionLogs, grievances, humanEscalations } from "@/db/schema";
import { handleRouteError, jsonOk } from "@/lib/api-response";

const createGrievanceSchema = z.object({
  rawInput: z
    .string()
    .trim()
    .min(3, "Complaint text must be at least 3 characters.")
    .max(2000, "Complaint text must be under 2000 characters."),
  citizenName: z.string().trim().max(120).optional(),
  citizenContact: z.string().trim().max(120).optional(),
});

/**
 * GET /api/grievances
 * Returns recent grievances with ordered decision traces, snapshots,
 * human escalations, and live accountability summary stats.
 */
export async function GET() {
  try {
    const db = getDb();
    const rows = await db.query.grievances.findMany({
      orderBy: [desc(grievances.createdAt)],
      limit: 50,
      with: {
        decisionLogs: { orderBy: [asc(decisionLogs.stepOrder)] },
        actionSnapshots: { orderBy: [desc(actionSnapshots.createdAt)] },
        humanEscalations: { orderBy: [desc(humanEscalations.createdAt)] },
      },
    });

    const stats = {
      total: rows.length,
      autoDispatched: rows.filter((r) => r.status === "AUTO_DISPATCHED").length,
      pendingHuman: rows.filter((r) => r.status === "PENDING_HUMAN_APPROVAL").length,
      rolledBack: rows.filter((r) => r.status === "ROLLED_BACK").length,
      duplicateOrSpam: rows.filter(
        (r) => r.status === "DUPLICATE_LINKED" || r.status === "REJECTED_SPAM"
      ).length,
    };

    return jsonOk({ grievances: rows, stats });
  } catch (err) {
    return handleRouteError(err);
  }
}

/**
 * POST /api/grievances
 * Executes the full 4-agent pipeline on an unseen citizen grievance.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createGrievanceSchema.parse(body);

    const result = await processCitizenGrievance({
      rawInput: parsed.rawInput,
      citizenName: parsed.citizenName,
      citizenContact: parsed.citizenContact,
    });

    return jsonOk(result, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
