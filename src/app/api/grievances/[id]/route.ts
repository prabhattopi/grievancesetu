import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { actionSnapshots, decisionLogs, grievances, humanEscalations } from "@/db/schema";
import { handleRouteError, jsonError, jsonOk } from "@/lib/api-response";

const uuidParamSchema = z.string().uuid("Invalid grievance ID format.");

/**
 * GET /api/grievances/[id]
 * Returns complete inspectable state for one grievance: metadata,
 * 3+ typed decision logs, pre/post action snapshots, and escalation history.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const grievanceId = uuidParamSchema.parse(id);

    const db = getDb();
    const record = await db.query.grievances.findFirst({
      where: eq(grievances.id, grievanceId),
      with: {
        decisionLogs: { orderBy: [asc(decisionLogs.stepOrder)] },
        actionSnapshots: { orderBy: [desc(actionSnapshots.createdAt)] },
        humanEscalations: { orderBy: [desc(humanEscalations.createdAt)] },
      },
    });

    if (!record) {
      return jsonError(`Grievance ${grievanceId} not found.`, 404);
    }

    return jsonOk(record);
  } catch (err) {
    return handleRouteError(err);
  }
}
