"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Database,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  STATUS_META,
  type GrievanceStats,
  type GrievanceWithTrace,
  type HealthStatusPayload,
} from "@/lib/ui-types";
import { AccountabilityDocsTab } from "./AccountabilityDocsTab";
import { ComplaintComposer } from "./ComplaintComposer";
import { DecisionTracePanel } from "./DecisionTracePanel";

type QueueFilter = "ALL" | "PENDING_HUMAN_APPROVAL" | "AUTO_DISPATCHED" | "ROLLED_BACK";

/**
 * Main GrievanceSetu Command Center Client Shell.
 * Connects live Neon DB records, 4-agent pipeline intake, human escalation,
 * rollback recovery, and embedded Decision Map documentation.
 */
export function GrievanceDashboard() {
  const [activeTab, setActiveTab] = useState<"console" | "docs">("console");
  const [filter, setFilter] = useState<QueueFilter>("ALL");
  const [grievances, setGrievances] = useState<GrievanceWithTrace[]>([]);
  const [stats, setStats] = useState<GrievanceStats>({
    total: 0,
    autoDispatched: 0,
    pendingHuman: 0,
    rolledBack: 0,
    duplicateOrSpam: 0,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const applyPayload = useCallback(
    (
      list: GrievanceWithTrace[],
      nextStats: GrievanceStats,
      nextHealth: HealthStatusPayload | null,
      preferSelectId?: string
    ) => {
      setGrievances(list);
      setStats(nextStats);
      if (nextHealth) {
        setHealth(nextHealth);
      }
      setSelectedId((prev) => {
        if (preferSelectId) return preferSelectId;
        if (prev && list.some((g) => g.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    },
    []
  );

  const fetchDashboardData = useCallback(async () => {
    const [gRes, hRes] = await Promise.all([
      fetch("/api/grievances", { cache: "no-store" }),
      fetch("/api/health", { cache: "no-store" }),
    ]);
    const gJson = await gRes.json();
    const hJson = await hRes.json();
    const nextHealth =
      hRes.ok && hJson.ok ? (hJson.data as HealthStatusPayload) : null;

    if (!gRes.ok || !gJson.ok) {
      return {
        error: (gJson.error as string) || "Failed to load grievances",
        list: null,
        nextStats: null,
        nextHealth,
      };
    }

    return {
      error: null,
      list: gJson.data.grievances as GrievanceWithTrace[],
      nextStats: gJson.data.stats as GrievanceStats,
      nextHealth,
    };
  }, []);

  const loadData = useCallback(
    async (preferSelectId?: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const { error, list, nextStats, nextHealth } = await fetchDashboardData();
        if (nextHealth) setHealth(nextHealth);
        if (error || !list || !nextStats) {
          throw new Error(error || "Failed to load grievances");
        }
        applyPayload(list, nextStats, nextHealth, preferSelectId);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Failed to reach server");
      } finally {
        setLoading(false);
      }
    },
    [applyPayload, fetchDashboardData]
  );

  useEffect(() => {
    let cancelled = false;
    fetchDashboardData()
      .then(({ error, list, nextStats, nextHealth }) => {
        if (cancelled) return;
        if (nextHealth) setHealth(nextHealth);
        if (error || !list || !nextStats) {
          setLoadError(error || "Failed to load grievances");
          return;
        }
        applyPayload(list, nextStats, nextHealth);
        setLoadError(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to reach server");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [applyPayload, fetchDashboardData]);

  const filteredGrievances =
    filter === "ALL"
      ? grievances
      : grievances.filter((g) => g.status === filter);

  const selectedGrievance =
    grievances.find((g) => g.id === selectedId) ?? filteredGrievances[0] ?? null;

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      {/* Top Navigation & System Health Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                GrievanceSetu
              </h1>
              <p className="text-xs text-slate-500">
                Accountable Civic AI Agent · Public Life &amp; Access
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Health Pill */}
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
              <Database className="h-3.5 w-3.5 text-indigo-600" />
              <span className="font-medium text-slate-700">
                {health?.database.ok
                  ? `Neon OK (${health.database.latencyMs}ms)`
                  : "DB Checking..."}
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-mono text-[11px] text-slate-600">
                {health?.config.geminiModel ?? "gemini-3.5-flash-lite"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab("console")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "console"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              Operations Console
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("docs")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "docs"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Decision Map &amp; Rules
            </button>

            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              title="Refresh data"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* KPI Row */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <KpiCard
            title="Total Grievances"
            value={stats.total}
            icon={<Activity className="h-4 w-4 text-slate-600" />}
          />
          <KpiCard
            title="Dispatched Tickets"
            value={stats.autoDispatched}
            icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
            accent="text-emerald-700"
          />
          <KpiCard
            title="Human Escalation Queue"
            value={stats.pendingHuman}
            icon={<ShieldAlert className="h-4 w-4 text-amber-600" />}
            accent="text-amber-700"
          />
          <KpiCard
            title="Rolled Back / Filtered"
            value={stats.rolledBack + stats.duplicateOrSpam}
            icon={<RotateCcw className="h-4 w-4 text-purple-600" />}
            accent="text-purple-700"
          />
        </div>

        {loadError && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {loadError}
          </div>
        )}

        {activeTab === "docs" ? (
          <AccountabilityDocsTab health={health} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left Column: Composer + Grievance Queue */}
            <div className="space-y-5 lg:col-span-5">
              <ComplaintComposer
                onSubmitted={async (newId) => {
                  await loadData(newId);
                }}
              />

              <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    Grievance Audit Queue ({filteredGrievances.length})
                  </h2>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        ["ALL", "All"],
                        ["PENDING_HUMAN_APPROVAL", "Needs Human"],
                        ["AUTO_DISPATCHED", "Dispatched"],
                        ["ROLLED_BACK", "Undone"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFilter(key)}
                        className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                          filter === key
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
                  {filteredGrievances.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      No grievances match this filter yet.
                    </p>
                  ) : (
                    filteredGrievances.map((item) => {
                      const meta = STATUS_META[item.status];
                      const active = selectedGrievance?.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedId(item.id)}
                          className={`w-full rounded-lg border p-3 text-left transition ${
                            active
                              ? "border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500"
                              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold text-indigo-700">
                              {item.trackingCode}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs font-medium text-slate-800">
                            {item.issueSummary ?? item.rawInput}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                            <span>{item.department ?? "Pending"}</span>
                            <span>·</span>
                            <span>
                              Conf:{" "}
                              {item.extractionConfidence !== null
                                ? `${Math.round(item.extractionConfidence * 100)}%`
                                : "—"}
                            </span>
                            <span>·</span>
                            <span>Risk: {item.riskScore ?? 0}/100</span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </section>
            </div>

            {/* Right Column: Deep Accountability & Trace Inspector */}
            <div className="lg:col-span-7">
              <DecisionTracePanel
                grievance={selectedGrievance}
                onActionCompleted={() => loadData(selectedGrievance?.id)}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function KpiCard({
  title,
  value,
  icon,
  accent = "text-slate-900",
}: {
  title: string;
  value: number;
  icon: React.ReactNode;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{title}</span>
        {icon}
      </div>
      <p className={`mt-1.5 text-2xl font-bold ${accent}`}>{value}</p>
    </div>
  );
}
