import { z } from "zod";
import { resolveHumanEscalation } from "@/agents/dispatcher-agent";
import { departmentValues } from "@/agents/types";
import { handleRouteError, jsonOk } from "@/lib/api-response";

const uuidParamSchema = z.string().uuid("Invalid grievance ID format.");

const resolveEscalationSchema = z.object({
  decision: z.enum(["APPROVE", "OVERRIDE", "REJECT"]),
  overrideDepartment: z.enum(departmentValues).optional(),
  overrideWard: z.string().trim().max(40).optional(),
  reviewerName: z.string().trim().min(2).max(100).default("Officer R. Sharma"),
  reviewerNotes: z.string().trim().min(3).max(500),
});

/**
 * POST /api/grievances/[id]/escalate-resolve
 * Allows a Municipal Officer to Approve, Override Department/Ward, or Reject
 * an escalated grievance that failed confidence or permission checks.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const grievanceId = uuidParamSchema.parse(id);
    const body = resolveEscalationSchema.parse(await request.json());

    const result = await resolveHumanEscalation({
      grievanceId,
      decision: body.decision,
      overrideDepartment: body.overrideDepartment,
      overrideWard: body.overrideWard,
      reviewerName: body.reviewerName,
      reviewerNotes: body.reviewerNotes,
    });

    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
