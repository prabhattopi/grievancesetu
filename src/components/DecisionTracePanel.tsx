"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  History,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from "lucide-react";
import type { Department } from "@/db/schema";
import {
  DECISION_TYPE_META,
  DEPARTMENT_LABELS,
  STATUS_META,
  type GrievanceWithTrace,
} from "@/lib/ui-types";

interface DecisionTracePanelProps {
  grievance: GrievanceWithTrace | null;
  onActionCompleted: () => Promise<void>;
}

const DEPARTMENTS: Department[] = [
  "WATER_SUPPLY",
  "ELECTRICITY",
  "ROADS_SANITATION",
  "EMERGENCY_HAZARD",
  "GENERAL_CIVIC",
];

/**
 * Inspectable "Shows the Work" Brain Panel.
 * Displays 3 typed decisions, permission verdicts, Human Officer Escalation
 * controls, and One-Click Undo / Rollback recovery with state diffs.
 */
export function DecisionTracePanel({
  grievance,
  onActionCompleted,
}: DecisionTracePanelProps) {
  const [reviewerName, setReviewerName] = useState("Officer R. Sharma");
  const [reviewerNotes, setReviewerNotes] = useState("");
  const [overrideDept, setOverrideDept] = useState<Department>("ELECTRICITY");
  const [overrideWard, setOverrideWard] = useState("");
  const [undoReason, setUndoReason] = useState("");
  const [rerouteDept, setRerouteDept] = useState<Department | "">("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  if (!grievance) {
    return (
      <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
        <Cpu className="mb-3 h-10 w-10 text-slate-400" />
        <h3 className="text-base font-semibold text-slate-800">
          Select or Submit a Grievance
        </h3>
        <p className="mt-1 max-w-md text-sm text-slate-500">
          Click any complaint on the left to inspect all 3 typed decisions (LLM, Scoring,
          Policy Rules), permission checks, human escalation controls, and rollback snapshots.
        </p>
      </div>
    );
  }

  const statusMeta = STATUS_META[grievance.status];
  const hasActiveDispatch = grievance.actionSnapshots.some((s) => !s.isUndone);
  const openEscalation = grievance.humanEscalations.find((e) => e.status === "OPEN");

  async function handleEscalationDecision(decision: "APPROVE" | "OVERRIDE" | "REJECT") {
    if (!grievance) return;
    if (reviewerNotes.trim().length < 3) {
      setActionError("Please enter brief officer verification notes (min 3 chars).");
      return;
    }

    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch(`/api/grievances/${grievance.id}/escalate-resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          overrideDepartment: decision === "OVERRIDE" ? overrideDept : undefined,
          overrideWard:
            decision === "OVERRIDE" && overrideWard.trim()
              ? overrideWard.trim()
              : undefined,
          reviewerName: reviewerName.trim() || "Officer R. Sharma",
          reviewerNotes: reviewerNotes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to resolve escalation");
      }
      setReviewerNotes("");
      setOverrideWard("");
      setActionSuccess(`Human escalation resolved with decision: ${decision}`);
      await onActionCompleted();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleRollback() {
    if (!grievance) return;
    if (undoReason.trim().length < 3) {
      setActionError("Please enter a reason for rollback/undo (min 3 chars).");
      return;
    }

    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch(`/api/grievances/${grievance.id}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          undoReason: undoReason.trim(),
          actor: `human:${reviewerName.trim() || "MunicipalOfficer"}`,
          rerouteDepartment: rerouteDept || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Rollback failed");
      }
      setUndoReason("");
      setRerouteDept("");
      setActionSuccess(
        rerouteDept
          ? `Dispatch rolled back & re-routed to ${rerouteDept}.`
          : "Dispatch cancelled and grievance restored to ROLLED_BACK."
      );
      await onActionCompleted();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Rollback failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header Summary Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-indigo-700">
                {grievance.trackingCode}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
              {grievance.externalTicketId && (
                <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs text-white">
                  Ticket: {grievance.externalTicketId}
                </span>
              )}
            </div>
            <h2 className="mt-2 text-base font-semibold text-slate-900">
              {grievance.issueSummary ?? "Pending analysis summary"}
            </h2>
            <p className="mt-1 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <span className="font-semibold text-slate-500">Raw Citizen Input: </span>
              &ldquo;{grievance.rawInput}&rdquo;
            </p>
          </div>
        </div>

        {/* Accountability Telemetry Strip */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <MetricBox
            label="Confidence"
            value={
              grievance.extractionConfidence !== null
                ? `${Math.round(grievance.extractionConfidence * 100)}%`
                : "—"
            }
            highlight={
              grievance.extractionConfidence !== null &&
              grievance.extractionConfidence < 0.78
                ? "warn"
                : "ok"
            }
          />
          <MetricBox
            label="Risk Score"
            value={grievance.riskScore !== null ? `${grievance.riskScore}/100` : "—"}
            highlight={
              grievance.riskScore !== null && grievance.riskScore >= 70 ? "danger" : "ok"
            }
          />
          <MetricBox
            label="Duplicate"
            value={
              grievance.duplicateScore !== null
                ? `${Math.round(grievance.duplicateScore * 100)}%`
                : "—"
            }
          />
          <MetricBox
            label="Department"
            value={
              grievance.assignedDepartment ?? grievance.department ?? "Unassigned"
            }
          />
          <MetricBox
            label="Ward / Area"
            value={grievance.wardNumber ?? grievance.locationLandmark ?? "Missing"}
            highlight={
              !grievance.wardNumber && !grievance.locationLandmark ? "warn" : "neutral"
            }
          />
        </div>

        {/* Permission Check Banner */}
        {grievance.permissionChecked && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            {grievance.permissionChecked === "AGENT_AUTO_DISPATCH_ALLOWED" ? (
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Lock className="h-4 w-4 shrink-0 text-amber-600" />
            )}
            <span className="font-semibold text-slate-700">Permission Check:</span>
            <code className="font-mono text-slate-800">
              {grievance.permissionChecked}
            </code>
          </div>
        )}
      </section>

      {actionError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {actionSuccess}
        </div>
      )}

      {/* Human Escalation Action Panel */}
      {openEscalation && (
        <section className="rounded-xl border-2 border-amber-300 bg-amber-50/70 p-5 shadow-sm">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="flex-1">
              <h3 className="text-sm font-bold text-amber-950">
                Human Officer Intervention Required
              </h3>
              <p className="mt-1 text-xs text-amber-900">
                {openEscalation.escalationReason}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {openEscalation.triggeredRules.map((rule) => (
                  <span
                    key={rule}
                    className="rounded bg-amber-200/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-950"
                  >
                    {rule}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={reviewerName}
              onChange={(e) => setReviewerName(e.target.value)}
              placeholder="Officer Name"
              className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none"
            />
            <input
              type="text"
              value={reviewerNotes}
              onChange={(e) => setReviewerNotes(e.target.value)}
              placeholder="Verification notes (required to act)"
              className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none"
            />
            <select
              value={overrideDept}
              onChange={(e) => setOverrideDept(e.target.value as Department)}
              className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none"
            >
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  Override Dept: {DEPARTMENT_LABELS[dept]}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={overrideWard}
              onChange={(e) => setOverrideWard(e.target.value)}
              placeholder="Confirmed Ward (optional, e.g. Ward 9)"
              className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none"
            />
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleEscalationDecision("APPROVE")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve Suggested Dispatch
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleEscalationDecision("OVERRIDE")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <UserCheck className="h-3.5 w-3.5" />
              Override Dept/Ward &amp; Dispatch
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleEscalationDecision("REJECT")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <XCircle className="h-3.5 w-3.5" />
              Reject Complaint
            </button>
          </div>
        </section>
      )}

      {/* 3 Typed Inspectable Decisions Trace */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Typed Decision Trace ({grievance.decisionLogs.length} Steps)
          </h3>
          <span className="text-xs text-slate-500">
            Auditable LLM + Scoring + Rule Pipeline
          </span>
        </div>

        <div className="space-y-3">
          {grievance.decisionLogs.map((log) => {
            const meta = DECISION_TYPE_META[log.decisionType];
            return (
              <div
                key={log.id}
                className={`rounded-lg border border-slate-200 border-l-4 p-3.5 ${meta.accentClass}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">{meta.title}</p>
                    <p className="font-mono text-[11px] text-slate-600">
                      {log.agentName} · {log.engineOrModel}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 shadow-xs">
                      {meta.badge}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {log.latencyMs}ms
                    </span>
                  </div>
                </div>

                <p className="mt-2 text-xs text-slate-800">{log.reasoning}</p>

                <details className="mt-2">
                  <summary className="cursor-pointer text-[11px] font-semibold text-indigo-700 hover:underline">
                    Inspect Raw Decision Payload JSON
                  </summary>
                  <pre className="mt-1.5 max-h-48 overflow-auto rounded-md bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
                    {JSON.stringify(log.outputPayload, null, 2)}
                  </pre>
                </details>
              </div>
            );
          })}
        </div>
      </section>

      {/* Action Snapshots & One-Click Rollback Recovery */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-purple-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Action History &amp; Rollback Recovery
            </h3>
          </div>
          <span className="text-xs text-slate-500">
            {grievance.actionSnapshots.length} snapshot(s)
          </span>
        </div>

        {hasActiveDispatch && (
          <div className="mb-4 rounded-lg border border-purple-200 bg-purple-50/70 p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-purple-950">
              <AlertTriangle className="h-4 w-4 text-purple-700" />
              Dispatched Mistakenly? Undo or Re-route Immediately
            </div>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={undoReason}
                onChange={(e) => setUndoReason(e.target.value)}
                placeholder="Audit reason (e.g. Wrong department assigned)"
                className="rounded-lg border border-purple-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none"
              />
              <select
                value={rerouteDept}
                onChange={(e) => setRerouteDept(e.target.value as Department | "")}
                className="rounded-lg border border-purple-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none"
              >
                <option value="">Undo Only (Restore to ROLLED_BACK)</option>
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    Cancel &amp; Re-route to {DEPARTMENT_LABELS[dept]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleRollback}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-purple-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {rerouteDept ? "Rollback & Re-route Dispatch" : "One-Click Undo Dispatch"}
            </button>
          </div>
        )}

        {grievance.actionSnapshots.length === 0 ? (
          <p className="text-xs text-slate-500">
            No external dispatch action executed yet (action paused or blocked by policy).
          </p>
        ) : (
          <div className="space-y-2.5">
            {grievance.actionSnapshots.map((snap) => (
              <div
                key={snap.id}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900">
                      {snap.actionType}
                    </span>
                    <span className="text-slate-500">by {snap.actor}</span>
                  </div>
                  {snap.isUndone ? (
                    <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-purple-800">
                      UNDONE
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      ACTIVE
                    </span>
                  )}
                </div>
                {snap.undoReason && (
                  <p className="mt-1 text-purple-900">
                    <span className="font-semibold">Reason:</span> {snap.undoReason}
                  </p>
                )}
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <pre className="overflow-auto rounded bg-white p-2 font-mono text-[10px] text-slate-700">
                    Prev: {JSON.stringify(snap.previousState, null, 2)}
                  </pre>
                  <pre className="overflow-auto rounded bg-white p-2 font-mono text-[10px] text-slate-700">
                    New: {JSON.stringify(snap.newState, null, 2)}
                  </pre>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function MetricBox({
  label,
  value,
  highlight = "neutral",
}: {
  label: string;
  value: string;
  highlight?: "ok" | "warn" | "danger" | "neutral";
}) {
  const tone =
    highlight === "danger"
      ? "border-rose-200 bg-rose-50 text-rose-800"
      : highlight === "warn"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : highlight === "ok"
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-slate-200 bg-slate-50 text-slate-800";

  return (
    <div className={`rounded-lg border px-3 py-2 ${tone}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
        {label}
      </p>
      <p className="mt-0.5 truncate text-xs font-bold">{value}</p>
    </div>
  );
}
