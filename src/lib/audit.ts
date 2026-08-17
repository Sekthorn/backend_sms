import type { NextRequest } from "next/server";
import { prisma } from "./prisma";
import { Prisma } from "@/generated/prisma/client";
import { getClientIp } from "./client-ip";

export interface AuditInput {
  userId?: bigint | null;
  action: string;
  module: string;
  targetType?: string | null;
  targetId?: string | null;
  result?: "SUCCESS" | "FAILURE";
  metadata?: Record<string, unknown> | null;
  request?: NextRequest | null;
}

/**
 * Writes a row to the existing `audit_logs` table. Never stores secrets or
 * passwords. Callers are responsible for passing only safe metadata.
 */
export async function writeAuditLog(input: AuditInput): Promise<void> {
  const ip = input.request ? getClientIp(input.request) : null;
  const userAgent = input.request ? (input.request.headers.get("user-agent") ?? null) : null;

  try {
    await prisma.audit_logs.create({
      data: {
        user_id: input.userId ?? null,
        action: input.action,
        module: input.module,
        target_type: input.targetType ?? null,
        target_id: input.targetId ?? null,
        ip_address: ip,
        user_agent: userAgent,
        result: input.result ?? "SUCCESS",
        metadata: input.metadata
          ? (input.metadata as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
  } catch (error) {
    // Audit failures must not break the primary operation.
    console.error("[audit] Failed to write audit log:", error);
  }
}

export interface AuditLogListQuery {
  page: number;
  limit: number;
  module?: string;
  action?: string;
  result?: "SUCCESS" | "FAILURE";
  staffId?: number;
}

export async function listAuditLogs(query: AuditLogListQuery) {
  const conditions: Prisma.audit_logsWhereInput[] = [];
  if (query.module) conditions.push({ module: query.module });
  if (query.action) conditions.push({ action: query.action });
  if (query.result) conditions.push({ result: query.result });
  if (query.staffId !== undefined) {
    conditions.push({ users: { staff_id: BigInt(query.staffId) } });
  }

  const where: Prisma.audit_logsWhereInput = conditions.length ? { AND: conditions } : {};

  const [total, rows] = await Promise.all([
    prisma.audit_logs.count({ where }),
    prisma.audit_logs.findMany({
      where,
      include: { users: { select: { id: true, username: true } } },
      orderBy: { id: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    data: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      action: r.action,
      module: r.module,
      targetType: r.target_type,
      targetId: r.target_id,
      ipAddress: r.ip_address,
      userAgent: r.user_agent,
      result: r.result,
      metadata: r.metadata,
      createdAt: r.created_at,
      user: r.users ? { id: r.users.id, username: r.users.username } : null,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}
