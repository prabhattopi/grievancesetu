import type {
  ActionSnapshot,
  DecisionLog,
  DecisionType,
  Department,
  Grievance,
  GrievanceStatus,
  HumanEscalation,
} from "@/db/schema";

export interface GrievanceWithTrace extends Grievance {
  decisionLogs: DecisionLog[];
  actionSnapshots: ActionSnapshot[];
  humanEscalations: HumanEscalation[];
}

export interface GrievanceStats {
  total: number;
  autoDispatched: number;
  pendingHuman: number;
  rolledBack: number;
  duplicateOrSpam: number;
}

export interface HealthStatusPayload {
  status: "ok" | "degraded";
  database: { ok: boolean; latencyMs: number; error?: string };
  config: {
    hasDatabase: boolean;
    hasGemini: boolean;
    isFullyConfigured: boolean;
    geminiModel: string;
    thresholds: {
      confidence: number;
      duplicateSimilarity: number;
      highRisk: number;
    };
  };
  timestamp: string;
}

export const DEPARTMENT_LABELS: Record<Department, string> = {
  WATER_SUPPLY: "Water Supply (Jal Board)",
  ELECTRICITY: "Electricity & Streetlights",
  ROADS_SANITATION: "Roads & Sanitation",
  EMERGENCY_HAZARD: "Emergency Civic Hazard",
  GENERAL_CIVIC: "General Civic Cell",
};

export const STATUS_META: Record<
  GrievanceStatus,
  { label: string; badgeClass: string }
> = {
  RECEIVED: {
    label: "Received",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
  },
  ANALYZING: {
    label: "Analyzing",
    badgeClass: "bg-sky-100 text-sky-800 border-sky-300",
  },
  AUTO_DISPATCHED: {
    label: "Dispatched",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
  },
  PENDING_HUMAN_APPROVAL: {
    label: "Needs Human Approval",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
  },
  DUPLICATE_LINKED: {
    label: "Duplicate Linked",
    badgeClass: "bg-indigo-100 text-indigo-800 border-indigo-300",
  },
  REJECTED_SPAM: {
    label: "Rejected (Spam/Noise)",
    badgeClass: "bg-rose-100 text-rose-800 border-rose-300",
  },
  ROLLED_BACK: {
    label: "Rolled Back (Undone)",
    badgeClass: "bg-purple-100 text-purple-900 border-purple-300",
  },
  RESOLVED: {
    label: "Resolved",
    badgeClass: "bg-teal-100 text-teal-800 border-teal-300",
  },
};

export const DECISION_TYPE_META: Record<
  DecisionType,
  { title: string; badge: string; accentClass: string }
> = {
  LLM_EXTRACTION: {
    title: "Decision 1: LLM Extraction & Normalization",
    badge: "LLM (Gemini 3.5 Flash-Lite)",
    accentClass: "border-l-blue-500 bg-blue-50/50",
  },
  SCORING_DUPLICATE_RISK: {
    title: "Decision 2: Duplicate, Spam & Hazard Scoring",
    badge: "Deterministic Scoring Model",
    accentClass: "border-l-violet-500 bg-violet-50/50",
  },
  RULE_POLICY_GATE: {
    title: "Decision 3: Policy, Permission & Confidence Gate",
    badge: "Hard Rule Engine",
    accentClass: "border-l-amber-500 bg-amber-50/50",
  },
};
