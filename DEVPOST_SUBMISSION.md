# Devpost Submission Kit — GrievanceSetu

Use these ready-to-paste fields directly in your Devpost submission tabs.

---

## Tab 1: Project Overview

### Project Name (max 60 chars)
`GrievanceSetu`

### Elevator Pitch (max 200 chars — currently 178 chars)
`Accountable multi-agent civic grievance router: parses Hinglish complaints via Gemini 3.5 Flash-Lite, enforces deterministic safety & confidence gates, escalates hazards, and supports 1-click undo.`

### Thumbnail Image
Upload `public/grievancesetu-banner.jpg` from the repository.

---

## Tab 2: Project Details

### Built With (Tags)
`next.js`, `typescript`, `tailwindcss`, `postgresql`, `neon`, `drizzle-orm`, `gemini-api`, `google-genai`, `zod`, `vitest`, `multi-agent`, `react`

### Try It Out Links
- GitHub Repository: `https://github.com/prabhattopi/grievancesetu`

### About the Project (Copy-Paste Markdown)

```markdown
## Inspiration
In Indian municipalities, citizens rarely submit complaints in neat dropdown forms—they write urgent, code-mixed Hindi/Hinglish messages like *"Ward 14 Ram Mandir chowk par 3 din se ganda paani aa raha hai"* or *"School ke paas bijli ke taar mein current hai"*. Traditional portals drop these unstructured complaints, while naive AI chatbots only reply with generic empathy without taking real action—or worse, blindly auto-route life-safety hazards without human oversight.

We built **GrievanceSetu** for the *Public Life & Access* track to prove that civic AI agents can be both autonomous and strictly accountable.

## What it does
GrievanceSetu transforms messy citizen grievances into auditable municipal actions through a **4-agent pipeline** with **3 typed, inspectable decisions**:

1. **Decision 1 (`LLM_EXTRACTION` — `IntakeNormalizationAgent`):** Uses **Gemini 3.5 Flash-Lite** with Zod JSON Schema constrained decoding to extract department, ward, landmark, safety hazards, missing fields, and an honest confidence score (`0.0–1.0`)—strictly instructed never to guess missing wards.
2. **Decision 2 (`SCORING_DUPLICATE_RISK` — `TriageScoringAgent`):** Runs deterministic Hinglish/English stopword-aware Jaccard similarity against active Neon Postgres tickets, spam heuristics (`0–100`), and a weighted hazard risk matrix (`0–100`).
3. **Decision 3 (`RULE_POLICY_GATE` — `PolicyAccountabilityAgent`):** Enforces 6 hard municipal rules covering spam blocking, duplicate linking, permission boundaries (`AGENT_AUTO_DISPATCH_ALLOWED` vs `AGENT_BLOCKED_REQUIRES_OFFICER`), confidence thresholds (`>= 0.78`), and missing-location gates.
4. **Execution & Recovery (`DispatcherAgent`):** Routine, high-confidence grievances receive a municipal ticket (`MUNI-WTR-...`) with an immutable pre/post JSONB state snapshot. Risky or ambiguous inputs pause honestly in the **Human Escalation Queue**. Officers can **Approve**, **Override Dept/Ward**, **Reject**, or trigger **One-Click Undo / Rollback & Re-route** on any dispatched ticket.

## How we built it
- **Full-Stack Framework:** Next.js 16 (App Router, Turbopack, React 19, TypeScript, Tailwind CSS v4)
- **LLM & Structured Validation:** `@google/genai` (`gemini-3.5-flash-lite`) + Zod v4 (`z.toJSONSchema`)
- **Database & Audit Persistence:** Neon Serverless PostgreSQL + Drizzle ORM across 4 relational tables (`grievances`, `decision_logs`, `action_snapshots`, `human_escalations`)
- **Verification:** 12 automated Vitest tests (including 7 failure/recovery tests) + live E2E integration runner against Gemini & Neon.

## Challenges we ran into
- Ensuring the LLM does not hallucinate missing ward numbers on vague complaints, solved via explicit negative constraints in the system prompt paired with a deterministic `RULE_05_MISSING_LOCATION_GATE`.
- Preventing stale CSS caching on soft browser refreshes in Next.js 16 Turbopack dev mode, solved by adding explicit `@source` scanning in `globals.css` and tuning `next.config.ts`.
- Designing reversible state transitions so even mistaken auto-dispatches or human overrides can be cleanly undone without losing audit history.

## Accomplishments that we're proud of
- **Zero Chatbot Wrappers:** Every request produces 3 typed `decision_logs` rows, permission verdicts, and real database state transitions.
- **Honest Failure:** Ambiguous complaints automatically pause (`PENDING_HUMAN_APPROVAL`) with exact triggered rule IDs visible in the UI.
- **One-Click Recovery:** Pre/post `action_snapshots` allow instant rollback or department re-routing with full audit trails.

## What we learned
- Separating **LLM extraction** from **deterministic scoring** and **hard policy rules** makes agentic systems dramatically easier to debug, test, and trust.
- Accountability isn't an afterthought—designing `decision_logs` and `action_snapshots` at the database schema level guarantees every action is inspectable and reversible.

## What's next for GrievanceSetu
- WhatsApp & voice-note (Hindi/regional audio) intake adapter into `IntakeNormalizationAgent`.
- Live webhook integration with city e-Governance / ward engineer field apps.
- Role-based Municipal Officer authentication and SLA escalation timers.
```

---

## Demo Video Recording Script (~2.5 Minutes — Covers All Required Proof)

1. **0:00 – 0:25 (Intro & Problem):** Show `http://localhost:3000` Operations Console. Explain *Public Life & Access*: messy Hinglish complaints + why chatbots aren't enough.
2. **0:25 – 1:00 (Happy Path — Auto-Dispatch + 3 Typed Decisions):** Click **"Routine Water (Auto-Dispatch)"** -> Submit -> Show `Dispatched` ticket (`MUNI-WTR-...`), `AGENT_AUTO_DISPATCH_ALLOWED`, and expand all 3 Decision Cards (LLM `gemini-3.5-flash-lite` -> Scoring -> Policy Gate).
3. **1:00 – 1:35 (Fails Honestly & Permission Gate):** Submit **"Vague / Missing Ward"** -> Show `Needs Human Approval` (`RULE_04_LOW_CONFIDENCE_GATE` + `RULE_05_MISSING_LOCATION_GATE`). Then submit **"Live Wire Hazard"** -> Show `Risk 100/100` & `AGENT_BLOCKED_REQUIRES_OFFICER`. Resolve via Officer Notes + **Approve**.
4. **1:35 – 2:15 (MANDATORY Incorrect Decision & Rollback Clip):** Select a dispatched ticket -> Enter undo reason `"Misrouted: drainage crew needed instead of water"` -> Select **"Cancel & Re-route to ROADS_SANITATION"** (or **One-Click Undo Dispatch**) -> Show `UNDONE` badge + `previousState` vs `newState` snapshot diff!
5. **2:15 – 2:30 (Decision Map & Test Suite):** Open **Decision Map & Rules** tab + show terminal `npm test` (`12/12 passed`).
