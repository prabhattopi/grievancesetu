import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * Vitest configuration for GrievanceSetu.
 * Resolves `@/*` imports identically to `tsconfig.json` so unit & integration
 * tests can import `@/lib/...` and `@/agents/...` cleanly.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
