import { asc, desc } from "drizzle-orm";
import { z } from "zod";
import { processCitizenGrievance } from "@/agents/orchestrator";
import { getDb } from "@/db";
import { ensureSchemaTables, isMissingRelationError } from "@/db/bootstrap";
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

async function fetchRecentGrievances() {
  const db = getDb();
  return db.query.grievances.findMany({
    orderBy: [desc(grievances.createdAt)],
    limit: 50,
    with: {
      decisionLogs: { orderBy: [asc(decisionLogs.stepOrder)] },
      actionSnapshots: { orderBy: [desc(actionSnapshots.createdAt)] },
      humanEscalations: { orderBy: [desc(humanEscalations.createdAt)] },
    },
  });
}

/**
 * GET /api/grievances
 * Returns recent grievances with ordered decision traces, snapshots,
 * human escalations, and live accountability summary stats.
 */
export async function GET() {
  try {
    let rows;
    try {
      rows = await fetchRecentGrievances();
    } catch (err) {
      if (!isMissingRelationError(err)) throw err;
      await ensureSchemaTables();
      rows = await fetchRecentGrievances();
    }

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

    const input = {
      rawInput: parsed.rawInput,
      citizenName: parsed.citizenName,
      citizenContact: parsed.citizenContact,
    };

    let result;
    try {
      result = await processCitizenGrievance(input);
    } catch (err) {
      if (!isMissingRelationError(err)) throw err;
      await ensureSchemaTables();
      result = await processCitizenGrievance(input);
    }

    return jsonOk(result, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
