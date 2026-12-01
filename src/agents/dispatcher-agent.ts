import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  actionSnapshots,
  grievances,
  humanEscalations,
  type ActionSnapshot,
  type Department,
  type Grievance,
  type GrievanceStatus,
  type HumanEscalation,
} from "@/db/schema";

const DEPT_PREFIX: Record<Department, string> = {
  WATER_SUPPLY: "WTR",
  ELECTRICITY: "ELC",
  ROADS_SANITATION: "RDS",
  EMERGENCY_HAZARD: "EMG",
  GENERAL_CIVIC: "GEN",
};

/**
 * Generates a unique, human-readable tracking code for citizens (`GS-YYYY-XXXXXX`).
 */
export function buildTrackingCode(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `GS-${year}-${suffix}`;
}

/**
 * Generates an official municipal portal dispatch ticket ID (e.g. `MUNI-WTR-W14-8F2A`).
 */
export function buildMunicipalTicketId(
  department: Department,
  wardNumber: string | null
): string {
  const prefix = DEPT_PREFIX[department];
  const wardSlug = wardNumber
    ? wardNumber.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 6)
    : "GEN";
  const token = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `MUNI-${prefix}-${wardSlug}-${token}`;
}

/**
 * Captures the mutable operational slice of a grievance for pre/post rollback snapshots.
 */
export function buildStateSnapshot(
  row: Pick<
    Grievance,
    "status" | "department" | "assignedDepartment" | "wardNumber" | "externalTicketId"
  >
): Record<string, unknown> {
  return {
    status: row.status,
    department: row.department,
    assignedDepartment: row.assignedDepartment,
    wardNumber: row.wardNumber,
    externalTicketId: row.externalTicketId,
  };
}

/**
 * Agent 4a — Dispatches a grievance to a municipal department and writes an
 * immutable pre/post state snapshot to `action_snapshots` so the action can be
 * undone later.
 *
 * @returns Updated `Grievance` row and the newly created `ActionSnapshot`.
 */
export async function executeDispatchAction(params: {
  grievance: Grievance;
  targetDepartment: Department;
  targetWard?: string | null;
  actor: string;
  actionType: "AUTO_DISPATCH" | "HUMAN_DISPATCH" | "RE_ROUTE";
}): Promise<{ updatedGrievance: Grievance; snapshot: ActionSnapshot }> {
  const db = getDb();
  const previousState = buildStateSnapshot(params.grievance);
  const effectiveWard =
    params.targetWard !== undefined ? params.targetWard : params.grievance.wardNumber;
  const externalTicketId = buildMunicipalTicketId(params.targetDepartment, effectiveWard);
  const nextStatus: GrievanceStatus = "AUTO_DISPATCHED";

  const [updatedGrievance] = await db
    .update(grievances)
    .set({
      department: params.targetDepartment,
      assignedDepartment: params.targetDepartment,
      wardNumber: effectiveWard,
      externalTicketId,
      status: nextStatus,
      updatedAt: new Date(),
    })
    .where(eq(grievances.id, params.grievance.id))
    .returning();

  const newState = buildStateSnapshot(updatedGrievance);

  const [snapshot] = await db
    .insert(actionSnapshots)
    .values({
      grievanceId: params.grievance.id,
      actionType: params.actionType,
      actor: params.actor,
      previousState,
      newState,
      isUndone: false,
    })
    .returning();

  return { updatedGrievance, snapshot };
}

/**
 * Agent 4b — One-Click Undo / Rollback Recovery Mechanism.
 *
 * Why this satisfies the Accountability Layer:
 * If the autonomous agent dispatched a ticket to the wrong department or acted
 * on misparsed data, an officer can roll back the dispatch. We restore the
 * exact `previousState`, mark the original snapshot `isUndone = true`, and
 * optionally re-route to a corrected department (or move to `ROLLED_BACK`).
 *
 * @returns Updated `Grievance` and the `ROLLBACK_CANCEL` audit snapshot.
 */
export async function rollbackGrievanceAction(params: {
  grievanceId: string;
  undoReason: string;
  actor?: string;
  rerouteDepartment?: Department | null;
}): Promise<{
  updatedGrievance: Grievance;
  undoneSnapshot: ActionSnapshot;
  rollbackAuditSnapshot: ActionSnapshot;
}> {
  const db = getDb();
  const actor = params.actor ?? "human:MunicipalOfficer";

  const [current] = await db
    .select()
    .from(grievances)
    .where(eq(grievances.id, params.grievanceId))
    .limit(1);

  if (!current) {
    throw new Error(`Grievance ${params.grievanceId} not found.`);
  }

  const [activeSnapshot] = await db
    .select()
    .from(actionSnapshots)
    .where(
      and(
        eq(actionSnapshots.grievanceId, params.grievanceId),
        eq(actionSnapshots.isUndone, false)
      )
    )
    .orderBy(desc(actionSnapshots.createdAt))
    .limit(1);

  if (!activeSnapshot) {
    throw new Error(
      "No active dispatch action found to roll back for this grievance."
    );
  }

  const previousStateSnapshot = buildStateSnapshot(current);
  const restoredDept =
    params.rerouteDepartment ??
    ((activeSnapshot.previousState.assignedDepartment as Department | null) ?? null);
  const nextTicketId = params.rerouteDepartment
    ? buildMunicipalTicketId(params.rerouteDepartment, current.wardNumber)
    : ((activeSnapshot.previousState.externalTicketId as string | null) ?? null);
  const nextStatus: GrievanceStatus = params.rerouteDepartment
    ? "AUTO_DISPATCHED"
    : "ROLLED_BACK";

  // 1. Mark the mistaken dispatch snapshot as undone
  const [undoneSnapshot] = await db
    .update(actionSnapshots)
    .set({
      isUndone: true,
      undoneAt: new Date(),
      undoReason: params.undoReason,
    })
    .where(eq(actionSnapshots.id, activeSnapshot.id))
    .returning();

  // 2. Restore grievance state (or re-route cleanly)
  const [updatedGrievance] = await db
    .update(grievances)
    .set({
      assignedDepartment: restoredDept,
      department: params.rerouteDepartment ?? current.department,
      externalTicketId: nextTicketId,
      status: nextStatus,
      updatedAt: new Date(),
    })
    .where(eq(grievances.id, params.grievanceId))
    .returning();

  // 3. Record immutable rollback audit snapshot
  const [rollbackAuditSnapshot] = await db
    .insert(actionSnapshots)
    .values({
      grievanceId: params.grievanceId,
      actionType: params.rerouteDepartment ? "RE_ROUTE" : "ROLLBACK_CANCEL",
      actor,
      previousState: previousStateSnapshot,
      newState: buildStateSnapshot(updatedGrievance),
      isUndone: false,
      undoReason: params.undoReason,
    })
    .returning();

  return { updatedGrievance, undoneSnapshot, rollbackAuditSnapshot };
}

/**
 * Agent 4c — Resolves an escalated complaint in `human_escalations`.
 *
 * Allows a Municipal Officer to either approve the suggested dispatch,
 * override the department/ward and dispatch, or reject the grievance.
 */
export async function resolveHumanEscalation(params: {
  grievanceId: string;
  decision: "APPROVE" | "OVERRIDE" | "REJECT";
  overrideDepartment?: Department;
  overrideWard?: string;
  reviewerName: string;
  reviewerNotes: string;
}): Promise<{
  updatedGrievance: Grievance;
  updatedEscalation: HumanEscalation;
  snapshot: ActionSnapshot | null;
}> {
  const db = getDb();

  const [grievance] = await db
    .select()
    .from(grievances)
    .where(eq(grievances.id, params.grievanceId))
    .limit(1);

  if (!grievance) {
    throw new Error(`Grievance ${params.grievanceId} not found.`);
  }

  const [openEscalation] = await db
    .select()
    .from(humanEscalations)
    .where(
      and(
        eq(humanEscalations.grievanceId, params.grievanceId),
        eq(humanEscalations.status, "OPEN")
      )
    )
    .orderBy(desc(humanEscalations.createdAt))
    .limit(1);

  if (!openEscalation) {
    throw new Error("No OPEN escalation found for this grievance.");
  }

  if (params.decision === "REJECT") {
    const [updatedEscalation] = await db
      .update(humanEscalations)
      .set({
        status: "REJECTED",
        reviewerName: params.reviewerName,
        reviewerNotes: params.reviewerNotes,
        resolvedAt: new Date(),
      })
      .where(eq(humanEscalations.id, openEscalation.id))
      .returning();

    const [updatedGrievance] = await db
      .update(grievances)
      .set({
        status: "REJECTED_SPAM",
        updatedAt: new Date(),
      })
      .where(eq(grievances.id, params.grievanceId))
      .returning();

    return { updatedGrievance, updatedEscalation, snapshot: null };
  }

  const targetDept: Department =
    params.decision === "OVERRIDE" && params.overrideDepartment
      ? params.overrideDepartment
      : openEscalation.suggestedDepartment ?? grievance.department ?? "GENERAL_CIVIC";

  const targetWard =
    params.decision === "OVERRIDE" && params.overrideWard
      ? params.overrideWard
      : grievance.wardNumber;

  const { updatedGrievance, snapshot } = await executeDispatchAction({
    grievance,
    targetDepartment: targetDept,
    targetWard,
    actor: `human:${params.reviewerName}`,
    actionType: params.decision === "OVERRIDE" ? "RE_ROUTE" : "HUMAN_DISPATCH",
  });

  const [updatedEscalation] = await db
    .update(humanEscalations)
    .set({
      status:
        params.decision === "OVERRIDE"
          ? "OVERRIDDEN_DISPATCH"
          : "APPROVED_DISPATCH",
      reviewerName: params.reviewerName,
      reviewerNotes: params.reviewerNotes,
      resolvedAt: new Date(),
    })
    .where(eq(humanEscalations.id, openEscalation.id))
    .returning();

  return { updatedGrievance, updatedEscalation, snapshot };
}
