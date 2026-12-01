import { z } from "zod";
import { rollbackGrievanceAction } from "@/agents/dispatcher-agent";
import { departmentValues } from "@/agents/types";
import { handleRouteError, jsonOk } from "@/lib/api-response";

const uuidParamSchema = z.string().uuid("Invalid grievance ID format.");

const rollbackSchema = z.object({
  undoReason: z.string().trim().min(3, "Provide an audit reason for rollback.").max(500),
  actor: z.string().trim().max(100).optional(),
  rerouteDepartment: z.enum(departmentValues).nullable().optional(),
});

/**
 * POST /api/grievances/[id]/rollback
 * Executes one-click Undo / Cancel & Re-route Dispatch using `action_snapshots`.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const grievanceId = uuidParamSchema.parse(id);
    const body = rollbackSchema.parse(await request.json());

    const result = await rollbackGrievanceAction({
      grievanceId,
      undoReason: body.undoReason,
      actor: body.actor,
      rerouteDepartment: body.rerouteDepartment ?? null,
    });

    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
