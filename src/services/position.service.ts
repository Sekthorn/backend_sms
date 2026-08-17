import type { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { AppError, errors } from "@/lib/errors";
import type { AuthUser } from "@/types/auth";
import { listStaffByPosition } from "@/services/staff.service";
import type { StaffListQuery } from "@/validators/staff.schema";
import type { CreatePositionInput, PositionListQuery, UpdatePositionInput } from "@/validators/position.schema";

const positionInclude = {
  departments: { select: { id: true, name: true } },
  _count: { select: { staff: true } },
} as const;

interface PositionRow {
  id: bigint;
  title: string;
  description: string | null;
  department_id: bigint;
  status: string;
  created_at: Date;
  updated_at: Date;
  departments: { id: bigint; name: string };
  _count: { staff: number };
}

export interface PositionDto {
  id: bigint;
  title: string;
  description: string | null;
  departmentId: bigint;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  department: { id: bigint; name: string };
  staffCount: number;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function toPositionDto(row: PositionRow): PositionDto {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    departmentId: row.department_id,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    department: { id: row.departments.id, name: row.departments.name },
    staffCount: row._count.staff,
  };
}

const SORTABLE: Record<string, string> = {
  title: "title",
  createdAt: "created_at",
  status: "status",
};

export async function listPositions(
  query: PositionListQuery,
): Promise<{ data: PositionDto[]; pagination: Pagination }> {
  const conditions: Prisma.positionsWhereInput[] = [];

  if (query.search) {
    conditions.push({ title: { contains: query.search } });
  }
  if (query.departmentId !== undefined) conditions.push({ department_id: BigInt(query.departmentId) });
  if (query.status) conditions.push({ status: query.status });

  const where: Prisma.positionsWhereInput = conditions.length ? { AND: conditions } : {};
  const orderBy = {
    [SORTABLE[query.sortBy]]: query.sortOrder,
  } as Prisma.positionsOrderByWithRelationInput;

  const [total, rows] = await Promise.all([
    prisma.positions.count({ where }),
    prisma.positions.findMany({
      where,
      include: positionInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    data: rows.map(toPositionDto),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getPositionById(id: bigint): Promise<PositionDto> {
  const row = await prisma.positions.findUnique({ where: { id }, include: positionInclude });
  if (!row) throw errors.notFound("Position not found");
  return toPositionDto(row);
}

async function assertActiveDepartment(departmentId: number): Promise<void> {
  const department = await prisma.departments.findUnique({ where: { id: BigInt(departmentId) } });
  if (!department) throw errors.validation("Department does not exist");
  if (department.status !== "ACTIVE") {
    throw errors.validation("Department must be active");
  }
}

async function assertTitleUnique(title: string, departmentId: number, excludeId?: bigint): Promise<void> {
  const duplicate = await prisma.positions.findFirst({
    where: {
      title,
      department_id: BigInt(departmentId),
      ...(excludeId !== undefined ? { id: { not: excludeId } } : {}),
    },
  });
  if (duplicate) {
    throw errors.conflict("A position with this title already exists in the department");
  }
}

export async function createPosition(
  input: CreatePositionInput,
  user: AuthUser,
  request: NextRequest,
): Promise<PositionDto> {
  await assertActiveDepartment(input.departmentId);
  await assertTitleUnique(input.title, input.departmentId);

  const created = await prisma.positions.create({
    data: {
      title: input.title,
      description: input.description ?? null,
      department_id: BigInt(input.departmentId),
      status: input.status ?? "ACTIVE",
    },
    include: positionInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "CREATE",
    module: "POSITION",
    targetType: "position",
    targetId: created.id.toString(),
    result: "SUCCESS",
    request,
  });

  return toPositionDto(created);
}

export async function updatePosition(
  id: bigint,
  input: UpdatePositionInput,
  user: AuthUser,
  request: NextRequest,
): Promise<PositionDto> {
  const existing = await prisma.positions.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Position not found");

  if (input.departmentId !== undefined) await assertActiveDepartment(input.departmentId);

  if (input.title !== undefined || input.departmentId !== undefined) {
    const title = input.title ?? existing.title;
    const departmentId = input.departmentId ?? Number(existing.department_id);
    await assertTitleUnique(title, departmentId, id);
  }

  const updated = await prisma.positions.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.departmentId !== undefined ? { department_id: BigInt(input.departmentId) } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
    include: positionInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "POSITION",
    targetType: "position",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toPositionDto(updated);
}

export async function deactivatePosition(
  id: bigint,
  user: AuthUser,
  request: NextRequest,
): Promise<PositionDto> {
  const existing = await prisma.positions.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Position not found");

  const activeStaffCount = await prisma.staff.count({
    where: { position_id: id, status: { not: "INACTIVE" } },
  });
  if (activeStaffCount > 0) {
    throw new AppError(
      409,
      "POSITION_HAS_ACTIVE_STAFF",
      "This position cannot be deactivated while active staff are assigned to it.",
    );
  }

  const updated = await prisma.positions.update({
    where: { id },
    data: { status: "INACTIVE" },
    include: positionInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "DEACTIVATE",
    module: "POSITION",
    targetType: "position",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toPositionDto(updated);
}

export async function getPositionStaff(id: bigint, query: StaffListQuery) {
  const position = await prisma.positions.findUnique({ where: { id }, select: { id: true } });
  if (!position) throw errors.notFound("Position not found");
  return listStaffByPosition(id, query);
}
