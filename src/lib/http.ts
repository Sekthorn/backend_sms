import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./errors";

/**
 * JSON.stringify replacer that converts BigInt values to numbers (or strings
 * when they exceed Number.MAX_SAFE_INTEGER). Prisma maps MySQL BIGINT columns
 * to JS `bigint`, which cannot be serialized directly.
 */
const bigintReplacer = (_key: string, value: unknown): unknown => {
  if (typeof value === "bigint") {
    return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value.toString();
  }
  return value;
};

export function jsonResponse(data: unknown, init?: ResponseInit): NextResponse {
  return new NextResponse(JSON.stringify(data, bigintReplacer), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      // API responses are dynamic data and must never be served from the
      // browser's HTTP cache — otherwise cross-module edits (e.g. adding a
      // check-out in Attendance) appear stale on other pages (Staff Profile).
      "Cache-Control": "no-store",
      ...(init?.headers ?? {}),
    },
  });
}

export function apiOk(data: unknown, status = 200): NextResponse {
  return jsonResponse({ success: true, data }, { status });
}

export function apiPaginated(data: unknown, pagination: unknown, status = 200): NextResponse {
  return jsonResponse({ success: true, data, pagination }, { status });
}

export function apiError(code: string, message: string, status: number): NextResponse {
  return jsonResponse({ success: false, error: { code, message } }, { status });
}

function isPrismaError(error: unknown): error is { code: string } {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code: unknown }).code === "string" &&
    /^P\d{4}$/.test((error as { code: string }).code)
  );
}

export function handleError(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return apiError(error.code, error.message, error.status);
  }

  if (error instanceof ZodError) {
    const message = error.issues
      .map((issue) => `${issue.path.length ? issue.path.join(".") : "value"}: ${issue.message}`)
      .join("; ");
    return apiError("VALIDATION_ERROR", message, 422);
  }

  if (isPrismaError(error)) {
    if (error.code === "P2002") {
      return apiError("CONFLICT", "A record with this unique value already exists", 409);
    }
    if (error.code === "P2025") {
      return apiError("NOT_FOUND", "Record not found", 404);
    }
    console.error("[api] Prisma error:", error);
    return apiError("INTERNAL_ERROR", "A database error occurred", 500);
  }

  console.error("[api] Unhandled error:", error);
  return apiError("INTERNAL_ERROR", "An unexpected error occurred", 500);
}

export function parseId(raw: string): bigint {
  if (!/^\d+$/.test(raw)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid id: ${raw}`);
  }
  return BigInt(raw);
}

export async function readJson<T = unknown>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid JSON body");
  }
}
