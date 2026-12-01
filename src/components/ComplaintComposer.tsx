"use client";

import { useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";

interface ComplaintComposerProps {
  onSubmitted: (newGrievanceId: string) => Promise<void>;
}

const SAMPLE_SCENARIOS = [
  {
    label: "Routine Water (Auto-Dispatch)",
    citizenName: "Meena Kumari",
    rawInput:
      "Ward 12 Patel Nagar main road par subah se drinking water pipeline leak ho rahi hai, paani waste ho raha hai.",
  },
  {
    label: "Live Wire Hazard (Permission Gate)",
    citizenName: "Suresh Yadav",
    rawInput:
      "Ward 5 Govt School gate ke paas bijli ka live taar toot kar paani mein gira hai, sparking ho rahi hai!",
  },
  {
    label: "Vague / Missing Ward (Fail Honestly)",
    citizenName: "Anonymous",
    rawInput:
      "Bhaiya yahan kal se bahut dikkat chal rahi hai kuch bhi theek nahi hai jaldi dekho.",
  },
  {
    label: "Spam / Noise (Rule Block)",
    citizenName: "Unknown",
    rawInput: "http://free-lottery-prize.xyz buy now winner claim!!!!",
  },
];

/**
 * Citizen Messy Complaint Input form.
 * Sends unstructured Hindi/Hinglish/English text to `POST /api/grievances`.
 */
export function ComplaintComposer({ onSubmitted }: ComplaintComposerProps) {
  const [citizenName, setCitizenName] = useState("");
  const [rawInput, setRawInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (rawInput.trim().length < 3) {
      setError("Please enter at least 3 characters describing the issue.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/grievances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          citizenName: citizenName.trim() || undefined,
          rawInput: rawInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to process grievance");
      }
      setRawInput("");
      setCitizenName("");
      await onSubmitted(json.data.grievance.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Submit Messy Citizen Grievance
          </h2>
          <p className="text-xs text-slate-500">
            Hindi, Hinglish, or English — all 4 agents inspect &amp; route in real time.
          </p>
        </div>
        <Sparkles className="h-4 w-4 text-indigo-600" />
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {SAMPLE_SCENARIOS.map((sample) => (
          <button
            key={sample.label}
            type="button"
            onClick={() => {
              setCitizenName(sample.citizenName);
              setRawInput(sample.rawInput);
              setError(null);
            }}
            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
          >
            {sample.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="text"
          value={citizenName}
          onChange={(e) => setCitizenName(e.target.value)}
          placeholder="Citizen Name (optional, e.g. Asha Patel)"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
        />

        <textarea
          rows={3}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          placeholder="e.g. Ward 14 Ram Mandir chowk ke paas 3 din se ganda paani aa raha hai..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
        />

        {error && (
          <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Running 4-Agent Accountability Pipeline...
            </>
          ) : (
            <>
              <Send className="h-4 w-4" />
              Run Multi-Agent Triage
            </>
          )}
        </button>
      </form>
    </section>
  );
}
