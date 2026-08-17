import type { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { errors } from "@/lib/errors";
import type { AuthUser } from "@/types/auth";
import type { CreateLeaveTypeInput, UpdateLeaveTypeInput } from "@/validators/leave.schema";

interface LeaveTypeRow {
  id: bigint;
  name: string;
  description: string | null;
  default_days: Prisma.Decimal;
  status: string;
  created_at: Date;
  updated_at: Date;
}

export interface LeaveTypeDto {
  id: bigint;
  name: string;
  description: string | null;
  defaultDays: number;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

function toDto(row: LeaveTypeRow): LeaveTypeDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    defaultDays: row.default_days.toNumber(),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getLeaveTypes(status?: "ACTIVE" | "INACTIVE"): Promise<LeaveTypeDto[]> {
  const rows = await prisma.leave_types.findMany({
    where: status ? { status } : {},
    orderBy: { id: "asc" },
  });
  return rows.map(toDto);
}

export async function getLeaveTypeById(id: bigint): Promise<LeaveTypeDto> {
  const row = await prisma.leave_types.findUnique({ where: { id } });
  if (!row) throw errors.notFound("Leave type not found");
  return toDto(row);
}

export async function createLeaveType(
  input: CreateLeaveTypeInput,
  user: AuthUser,
  request: NextRequest,
): Promise<LeaveTypeDto> {
  if (await prisma.leave_types.findUnique({ where: { name: input.name } })) {
    throw errors.conflict("Leave type name already exists");
  }

  const created = await prisma.leave_types.create({
    data: {
      name: input.name,
      description: input.description ?? null,
      default_days: input.defaultDays ?? 0,
      status: input.status ?? "ACTIVE",
    },
  });

  await writeAuditLog({
    userId: user.id,
    action: "CREATE",
    module: "LEAVE",
    targetType: "leave_type",
    targetId: created.id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(created);
}

export async function updateLeaveType(
  id: bigint,
  input: UpdateLeaveTypeInput,
  user: AuthUser,
  request: NextRequest,
): Promise<LeaveTypeDto> {
  const existing = await prisma.leave_types.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Leave type not found");

  if (input.name && input.name !== existing.name) {
    if (await prisma.leave_types.findUnique({ where: { name: input.name } })) {
      throw errors.conflict("Leave type name already exists");
    }
  }

  const updated = await prisma.leave_types.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.defaultDays !== undefined ? { default_days: input.defaultDays } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
  });

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "LEAVE",
    targetType: "leave_type",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}

export async function deactivateLeaveType(
  id: bigint,
  user: AuthUser,
  request: NextRequest,
): Promise<LeaveTypeDto> {
  const existing = await prisma.leave_types.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Leave type not found");

  const updated = await prisma.leave_types.update({
    where: { id },
    data: { status: "INACTIVE" },
  });

  await writeAuditLog({
    userId: user.id,
    action: "DEACTIVATE",
    module: "LEAVE",
    targetType: "leave_type",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}
