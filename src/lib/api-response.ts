import { NextResponse } from "next/server";
import { ZodError } from "zod";

/**
 * Standard JSON success response wrapper.
 */
export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

/**
 * Standard JSON error response wrapper.
 */
export function jsonError(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    { ok: false, error: message, ...(details ? { details } : {}) },
    { status }
  );
}

/**
 * Central error-to-HTTP mapper shared by all API routes so Zod validation,
 * missing records, and runtime failures produce consistent JSON responses.
 */
export function handleRouteError(err: unknown) {
  if (err instanceof ZodError) {
    return jsonError("Validation failed", 400, err.issues);
  }

  const message = err instanceof Error ? err.message : "Unexpected server error";
  if (/not found/i.test(message)) {
    return jsonError(message, 404);
  }
  if (/no active dispatch|no open escalation/i.test(message)) {
    return jsonError(message, 409);
  }

  return jsonError(message, 500);
}
