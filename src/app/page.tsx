import { GrievanceDashboard } from "@/components/GrievanceDashboard";

/**
 * Root entry page for GrievanceSetu.
 * Delegates interactive operations console and live Neon/Gemini inspection to
 * `GrievanceDashboard`.
 */
export default function HomePage() {
  return <GrievanceDashboard />;
}
