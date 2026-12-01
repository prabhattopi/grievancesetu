# Testing Evidence — GrievanceSetu

This document satisfies the **Testing Evidence** requirement for the *"Agents that act. Systems that answer."* hackathon:
- **12 Automated Unit & Policy Tests** (`src/agents/accountability.test.ts`), including **7 failure-oriented / recovery test cases**.
- **5 Live End-to-End Integration Scenarios** (`src/agents/run-e2e-suite.ts`) hitting live **Gemini `gemini-3.5-flash-lite`** and **Neon Serverless PostgreSQL**.
- **Recorded Incorrect-Decision Recovery Walkthrough** showing how a misrouted dispatch is rolled back and re-routed with an immutable audit snapshot.

---

## 1. Automated Test Matrix (`npm test`)

| Test ID | Category | Scenario / Input | Expected Outcome | Decision Types Exercised |
| :--- | :--- | :--- | :--- | :--- |
| **TC-01** | Normal | Clear Hinglish water pipe burst (`Ward 14`, conf `0.92`) | `AUTO_DISPATCH` + `AGENT_AUTO_DISPATCH_ALLOWED` | Scoring + Policy Gate |
| **TC-02** | Normal | Broken streetlight + pothole (`Ward 7`, conf `0.90`) | `AUTO_DISPATCH` (`riskScore < 70`) | Scoring + Policy Gate |
| **TC-03** | Normal | Routine streetlight timer issue (`Ward 3`, conf `0.87`) | `AUTO_DISPATCH` (`riskScore = 0`) | Scoring + Policy Gate |
| **TC-04** | Edge | Explicit landmark (`Bus Stand Gate 2`), `wardNumber: null` | `AUTO_DISPATCH` (landmark suffices) | Scoring + Policy Gate |
| **TC-05** | Integrity | Ticket ID, tracking code & pre/post state snapshot builder | Valid `GS-YYYY-...`, `MUNI-...` & snapshot keys | Execution / Recovery |
| **TC-06** | **Failure #1** | Ambiguous input with low LLM confidence (`0.52 < 0.78`) | `ESCALATE_HUMAN` (`RULE_04_LOW_CONFIDENCE_GATE`) | Policy Gate |
| **TC-07** | **Failure #2** | Both `wardNumber` & `locationLandmark` missing (`null`) | `ESCALATE_HUMAN` (`RULE_05_MISSING_LOCATION_GATE`) | Scoring + Policy Gate |
| **TC-08** | **Failure #3** | Live electric wire near school (`riskScore >= 70`) | `ESCALATE_HUMAN` (`RULE_03_HAZARD_PERMISSION_GATE`) | Scoring + Permission |
| **TC-09** | **Failure #4** | Duplicate complaint matching open Ward 14 ticket (`>= 0.75`) | `LINK_DUPLICATE` (`RULE_02_DUPLICATE_LINK`) | Dedup Scoring + Policy |
| **TC-10** | **Failure #5** | Promotional lottery URL spam (`spamScore >= 70`) | `REJECT_SPAM` (`RULE_01_SPAM_BLOCK`) | Spam Scoring + Policy |
| **TC-11** | **Failure #6** | Malformed LLM JSON (`confidence: 1.45` or invalid dept) | Throws Zod validation error loudly | Schema Validation |
| **TC-12** | **Failure #7** | Stricter policy cutoff override (`0.82 < 0.90`) | Blocks auto-action & escalates safely | Policy Configurability |

---

## 2. How the System Handles an Incorrect Decision (Recovery Walkthrough)

1. Suppose a citizen submits: *"Ward 7 Station Road par 4 din se street light kharab hai aur bada pothole bhi hai"*, and Agent 1 routes it to `ROADS_SANITATION` (`MUNI-RDS-WARD7-XXXX`).
2. Before updating `grievances`, Agent 4 (`executeDispatchAction`) saves an immutable `action_snapshots` row containing:
   - `previousState`: `{ status: "ANALYZING", assignedDepartment: null, externalTicketId: null }`
   - `newState`: `{ status: "AUTO_DISPATCHED", assignedDepartment: "ROADS_SANITATION", externalTicketId: "MUNI-RDS-WARD7-XXXX" }`
3. A Municipal Officer inspects the ticket in the UI (or via `POST /api/grievances/[id]/rollback`), spots that electricity crew is needed first, and triggers **Rollback & Re-route** (`rerouteDepartment: "ELECTRICITY"` or undo to `ROLLED_BACK`).
4. Agent 4 marks the mistaken snapshot `isUndone: true` with `undoneAt` & `undoReason`, restores/re-routes the grievance state, and writes a new `ROLLBACK_CANCEL` / `RE_ROUTE` audit snapshot.

---

## 3. Running Tests Yourself

```bash
# 1. Run all 12 deterministic unit & failure tests (fast, offline)
npm test

# 2. Run live E2E pipeline + rollback test against Gemini 3.5 Flash-Lite & Neon DB
npx tsx src/agents/run-e2e-suite.ts
```
