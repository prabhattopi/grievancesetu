# 🛡️ GrievanceSetu — Accountable Civic AI Agent

> **Track:** Public Life & Access · *Agents that act. Systems that answer.*  
> **Core Promise:** Turn messy Hindi/Hinglish/English citizen grievances into auditable municipal dispatches — with strict permission checks, honest confidence escalations, and one-click rollback recovery.

![GrievanceSetu Banner](./public/grievancesetu-banner.jpg)

---

## 🎯 Problem Statement

Municipal grievance portals fail citizens in two ways:
1. **Messy Real-World Inputs:** Citizens complain in code-mixed Hinglish, Hindi, or English without knowing exact department codes (*"Ward 14 Ram Mandir chowk par 3 din se ganda paani aa raha hai"*).
2. **Unsafe Automation vs. Manual Bottlenecks:** Pure LLM chatbots only generate polite replies without dispatching tickets, whereas naive auto-routers silently misroute life-safety hazards (like live electric wires near schools) or guess missing ward numbers.

**GrievanceSetu** bridges citizens and municipal operations using a **4-Agent Accountable Pipeline** that separates language understanding, deterministic scoring, hard policy rules, and reversible execution.

---

## 🧭 Multi-Agent Flow & Accountability Architecture

```mermaid
flowchart LR
    A["📱 Messy Citizen Input<br/>(Hindi / Hinglish / English)"] --> B["🧠 Agent 1: IntakeNormalizationAgent<br/>Decision 1: LLM_EXTRACTION<br/>(Gemini 3.5 Flash-Lite + Zod)"]
    B --> C["📊 Agent 2: TriageScoringAgent<br/>Decision 2: SCORING_DUPLICATE_RISK<br/>(Jaccard Dedup + Spam + Risk Matrix)"]
    C --> D["⚖️ Agent 3: PolicyAccountabilityAgent<br/>Decision 3: RULE_POLICY_GATE<br/>(6 Deterministic Governance Rules)"]

    D -->|"🚫 Spam >= 70"| E["🗑️ REJECTED_SPAM<br/>(Blocked by Spam Filter)"]
    D -->|"🔁 Similarity >= 0.75"| F["🔗 DUPLICATE_LINKED<br/>(Linked to Open Ticket)"]
    D -->|"⚠️ Low Conf < 0.78 OR<br/>Risk >= 70 OR Missing Location"| G["🧑‍✈️ Human Escalation Queue<br/>(PENDING_HUMAN_APPROVAL)<br/>Approve / Override / Reject"]
    D -->|"✅ All Gates Passed &<br/>Permission Allowed"| H["🚀 Agent 4: DispatcherAgent<br/>Generate MUNI-... Ticket +<br/>Save Pre/Post Snapshot"]

    G -->|"Officer Approves / Overrides"| H
    H -->|"⏪ Mistaken Route Detected"| I["↩️ One-Click Rollback / Re-route<br/>(Restore Previous State + Audit Log)"]
```

---

## 🗺️ Decision Map (3+ Typed, Inspectable Decisions)

Every grievance writes 3 typed, immutable audit records into PostgreSQL (`decision_logs`):

| Step | Agent | Decision Type | Engine / Model | Why This Approach Was Selected |
| :--- | :--- | :--- | :--- | :--- |
| **1** | `IntakeNormalizationAgent` | `LLM_EXTRACTION` | `gemini-3.5-flash-lite` + `z.toJSONSchema` | Citizens write unstructured Hinglish/Hindi/English. An LLM is essential for semantic extraction while strictly returning `null` for missing wards. |
| **2** | `TriageScoringAgent` | `SCORING_DUPLICATE_RISK` | Jaccard Token Dedup + Weighted Hazard Matrix | Duplicate similarity against Neon DB tickets, spam detection, and safety risk (`0–100`) must be deterministic, reproducible, and hallucination-free. |
| **3** | `PolicyAccountabilityAgent` | `RULE_POLICY_GATE` | 6 Hard Municipal Policy Rules | Permission boundaries and confidence cutoffs are governance contracts; they must execute deterministically (`confidence = 1.0`), never probabilistically. |
| **4** | `DispatcherAgent` | `EXECUTION_AND_RECOVERY` | Drizzle ORM + `action_snapshots` | Executes ticket creation and saves exact `previousState` / `newState` JSONB snapshots so any mistaken action can be undone or re-routed. |

---

## 🔒 Accountability Layer

1. **Data Sources & State Machine (`src/db/schema.ts`):**
   - **Database:** Neon Serverless PostgreSQL (`@neondatabase/serverless` + `drizzle-orm`).
   - **Tables:** `grievances`, `decision_logs`, `action_snapshots`, `human_escalations`.
   - **States:** `RECEIVED` → `ANALYZING` → `AUTO_DISPATCHED` | `PENDING_HUMAN_APPROVAL` | `DUPLICATE_LINKED` | `REJECTED_SPAM` | `ROLLED_BACK` | `RESOLVED`.
2. **Permissions & Access Controls:**
   - Autonomous agent holds `AGENT_AUTO_DISPATCH_ALLOWED` **only** for routine civic departments (`WATER_SUPPLY`, `ELECTRICITY`, `ROADS_SANITATION`, `GENERAL_CIVIC`) with `riskScore < 70`.
   - `EMERGENCY_HAZARD` or `riskScore >= 70` (e.g., live electric wires, gas leaks) triggers `AGENT_BLOCKED_REQUIRES_OFFICER`.
3. **Confidence Thresholds & Honest Failure:**
   - Configurable via `.env`: `CONFIDENCE_THRESHOLD=0.78`, `DUPLICATE_SIMILARITY_THRESHOLD=0.75`, `HIGH_RISK_THRESHOLD=70`.
   - When `extractionConfidence < 0.78` or both `wardNumber` & `locationLandmark` are `null`, the system refuses to guess and pauses in `PENDING_HUMAN_APPROVAL`.
4. **Human Intervention & Escalation:**
   - Municipal Officers review escalated cases in the UI (`POST /api/grievances/[id]/escalate-resolve`) to **Approve**, **Override Dept/Ward & Dispatch**, or **Reject** with mandatory verification notes.
5. **Recovery / Undo Mechanism:**
   - Every dispatch captures `previousState` and `newState` in `action_snapshots`.
   - Officers can trigger **One-Click Undo** or **Cancel & Re-route Dispatch** (`POST /api/grievances/[id]/rollback`), restoring prior state and logging a `ROLLBACK_CANCEL` / `RE_ROUTE` audit record.

---

## 🧪 Testing Evidence

- **12 Automated Vitest Cases** ([src/agents/accountability.test.ts](./src/agents/accountability.test.ts)), including **7 failure-oriented / recovery tests**.
- **5 Live E2E Integration Cases + Rollback Probe** ([src/agents/run-e2e-suite.ts](./src/agents/run-e2e-suite.ts)).
- Full test matrix & incorrect-decision walkthrough in [TESTING.md](./TESTING.md).

---

## 🛠️ Tech Stack

- **Frontend & Backend:** Next.js `16.4.6` (App Router, Turbopack, React `19.3.0`, TypeScript, Tailwind CSS v4)
- **AI / Structured Outputs:** `@google/genai` (`^3.6.1`) with `gemini-3.5-flash-lite` + `zod` (`^4.6.7`)
- **Database & ORM:** Neon Serverless PostgreSQL (`@neondatabase/serverless`) + `drizzle-orm`
- **Testing:** `vitest` + `tsx`

---

## ⚙️ Local Setup

```bash
# 1. Clone & install
git clone https://github.com/prabhattopi/grievancesetu.git
cd grievancesetu
npm install

# 2. Configure environment
cp .env.example .env
# Fill DATABASE_URL (Neon) and GEMINI_API_KEY (Google AI Studio)

# 3. Push schema to Neon Postgres
npm run db:push

# 4. Run 12 automated tests
npm test

# 5. Start dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
