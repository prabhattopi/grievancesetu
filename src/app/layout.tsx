import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GrievanceSetu — Accountable Civic AI Agent",
  description:
    "Multi-agent public grievance triage with typed decisions, permission gates, human escalation, and one-click rollback.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
