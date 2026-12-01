"use client";

import type { HealthStatusPayload } from "@/lib/ui-types";

/**
 * In-app Decision Map & Accountability Layer reference view for judges.
 */
export function AccountabilityDocsTab({
  health,
}: {
  health: HealthStatusPayload | null;
}) {
  const thresholds = health?.config.thresholds ?? {
    confidence: 0.78,
    duplicateSimilarity: 0.75,
    highRisk: 70,
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">
          Decision Map — 3 Typed, Inspectable Decisions
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          GrievanceSetu separates language understanding, mathematical scoring, and hard
          policy gates so no single LLM call can trigger unverified municipal actions.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <th className="p-3 font-semibold">Step &amp; Agent</th>
                <th className="p-3 font-semibold">Decision Type</th>
                <th className="p-3 font-semibold">Engine / Model</th>
                <th className="p-3 font-semibold">Why This Approach Was Selected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              <tr>
                <td className="p-3 font-semibold">1. IntakeNormalizationAgent</td>
                <td className="p-3 font-mono text-blue-700">LLM_EXTRACTION</td>
                <td className="p-3 font-mono">
                  {health?.config.geminiModel ?? "gemini-3.5-flash-lite"} + Zod JSON Schema
                </td>
                <td className="p-3">
                  Citizens write messy Hinglish/Hindi/English. An LLM is needed to
                  understand semantics without guessing missing wards.
                </td>
              </tr>
              <tr>
                <td className="p-3 font-semibold">2. TriageScoringAgent</td>
                <td className="p-3 font-mono text-violet-700">SCORING_DUPLICATE_RISK</td>
                <td className="p-3 font-mono">Jaccard Token Dedup + Risk Matrix</td>
                <td className="p-3">
                  Duplicate similarity, spam detection, and hazard severity must be
                  deterministic, reproducible, and free of LLM hallucinations.
                </td>
              </tr>
              <tr>
                <td className="p-3 font-semibold">3. PolicyAccountabilityAgent</td>
                <td className="p-3 font-mono text-amber-700">RULE_POLICY_GATE</td>
                <td className="p-3 font-mono">Hard Policy Rules (6 Gates)</td>
                <td className="p-3">
                  Permission checks and safety thresholds are strict municipal governance
                  contracts and must never rely on probabilistic tokens.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">
            Accountability Thresholds &amp; Permissions
          </h3>
          <ul className="mt-3 space-y-2 text-xs text-slate-700">
            <li>
              <strong>Confidence Cutoff:</strong> Auto-dispatch requires extraction
              confidence &ge;{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                {thresholds.confidence}
              </code>
              . Lower scores pause in Human Approval.
            </li>
            <li>
              <strong>Permission Boundary:</strong> Autonomous agent holds{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                AUTO_DISPATCH
              </code>{" "}
              only for routine complaints with Risk &lt;{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                {thresholds.highRisk}
              </code>
              .{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                EMERGENCY_HAZARD
              </code>{" "}
              requires Municipal Officer sign-off.
            </li>
            <li>
              <strong>Duplicate Gate:</strong> Similarity &ge;{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                {thresholds.duplicateSimilarity}
              </code>{" "}
              links to existing ticket instead of spamming field crews.
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">
            State History &amp; Rollback Recovery
          </h3>
          <ul className="mt-3 space-y-2 text-xs text-slate-700">
            <li>
              <strong>Pre/Post Snapshots:</strong> Every dispatch saves{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                previousState
              </code>{" "}
              and{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
                newState
              </code>{" "}
              in PostgreSQL <code className="font-mono">action_snapshots</code>.
            </li>
            <li>
              <strong>One-Click Undo / Re-route:</strong> Officers can cancel a mistaken
              dispatch (restoring <code className="font-mono">ROLLED_BACK</code>) or
              cancel &amp; re-route to the correct department with an immutable audit reason.
            </li>
            <li>
              <strong>Audit Persistence:</strong> Stored in Neon Serverless PostgreSQL via
              Drizzle ORM across 4 normalized tables.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
