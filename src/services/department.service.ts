import type { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { AppError, errors } from "@/lib/errors";
import type { AuthUser } from "@/types/auth";
import { listStaffByDepartment } from "@/services/staff.service";
import type { StaffListQuery } from "@/validators/staff.schema";
import type {
  CreateDepartmentInput,
  DepartmentListQuery,
  UpdateDepartmentInput,
} from "@/validators/department.schema";

const departmentInclude = {
  staff_departments_manager_idTostaff: {
    select: { id: true, employee_id: true, first_name: true, last_name: true },
  },
  _count: { select: { staff_staff_department_idTodepartments: true, positions: true } },
} as const;

const departmentDetailInclude = {
  ...departmentInclude,
  positions: { select: { id: true, title: true, status: true }, orderBy: { id: "asc" as const } },
} as const;

interface DepartmentRow {
  id: bigint;
  department_code: string;
  name: string;
  description: string | null;
  manager_id: bigint | null;
  status: string;
  created_at: Date;
  updated_at: Date;
  staff_departments_manager_idTostaff: {
    id: bigint;
    employee_id: string;
    first_name: string;
    last_name: string;
  } | null;
  _count: { staff_staff_department_idTodepartments: number; positions: number };
}

interface DepartmentDetailRow extends DepartmentRow {
  positions: { id: bigint; title: string; status: string }[];
}

export interface DepartmentDto {
  id: bigint;
  code: string;
  name: string;
  description: string | null;
  managerId: bigint | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  manager: { id: bigint; employeeId: string; firstName: string; lastName: string } | null;
  staffCount: number;
  positionCount: number;
}

export interface DepartmentDetailDto extends DepartmentDto {
  positions: { id: bigint; title: string; status: string }[];
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function toDepartmentDto(row: DepartmentRow): DepartmentDto {
  return {
    id: row.id,
    code: row.department_code,
    name: row.name,
    description: row.description,
    managerId: row.manager_id,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    manager: row.staff_departments_manager_idTostaff
      ? {
          id: row.staff_departments_manager_idTostaff.id,
          employeeId: row.staff_departments_manager_idTostaff.employee_id,
          firstName: row.staff_departments_manager_idTostaff.first_name,
          lastName: row.staff_departments_manager_idTostaff.last_name,
        }
      : null,
    staffCount: row._count.staff_staff_department_idTodepartments,
    positionCount: row._count.positions,
  };
}

function toDepartmentDetailDto(row: DepartmentDetailRow): DepartmentDetailDto {
  return {
    ...toDepartmentDto(row),
    positions: row.positions.map((p) => ({ id: p.id, title: p.title, status: p.status })),
  };
}

const SORTABLE: Record<string, string> = {
  name: "name",
  code: "department_code",
  createdAt: "created_at",
  status: "status",
};

export async function listDepartments(
  query: DepartmentListQuery,
): Promise<{ data: DepartmentDto[]; pagination: Pagination }> {
  const conditions: Prisma.departmentsWhereInput[] = [];

  if (query.search) {
    conditions.push({
      OR: [
        { name: { contains: query.search } },
        { department_code: { contains: query.search } },
        { staff_departments_manager_idTostaff: { first_name: { contains: query.search } } },
        { staff_departments_manager_idTostaff: { last_name: { contains: query.search } } },
      ],
    });
  }
  if (query.status) conditions.push({ status: query.status });
  if (query.managerId !== undefined) conditions.push({ manager_id: BigInt(query.managerId) });

  const where: Prisma.departmentsWhereInput = conditions.length ? { AND: conditions } : {};
  const orderBy = {
    [SORTABLE[query.sortBy]]: query.sortOrder,
  } as Prisma.departmentsOrderByWithRelationInput;

  const [total, rows] = await Promise.all([
    prisma.departments.count({ where }),
    prisma.departments.findMany({
      where,
      include: departmentInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    data: rows.map(toDepartmentDto),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getDepartmentById(id: bigint): Promise<DepartmentDetailDto> {
  const row = await prisma.departments.findUnique({ where: { id }, include: departmentDetailInclude });
  if (!row) throw errors.notFound("Department not found");
  return toDepartmentDetailDto(row);
}

async function assertActiveManager(managerId: number): Promise<void> {
  const manager = await prisma.staff.findUnique({ where: { id: BigInt(managerId) } });
  if (!manager) throw errors.validation("Manager does not exist");
  if (manager.status === "INACTIVE") {
    throw errors.validation("Manager must be an active staff member");
  }
}

export async function createDepartment(
  input: CreateDepartmentInput,
  user: AuthUser,
  request: NextRequest,
): Promise<DepartmentDto> {
  if (await prisma.departments.findUnique({ where: { department_code: input.code } })) {
    throw errors.conflict("Department code already exists");
  }
  if (await prisma.departments.findUnique({ where: { name: input.name } })) {
    throw errors.conflict("Department name already exists");
  }
  if (input.managerId != null) await assertActiveManager(input.managerId);

  const created = await prisma.departments.create({
    data: {
      department_code: input.code,
      name: input.name,
      description: input.description ?? null,
      manager_id: input.managerId != null ? BigInt(input.managerId) : null,
      status: input.status ?? "ACTIVE",
    },
    include: departmentInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "CREATE",
    module: "DEPARTMENT",
    targetType: "department",
    targetId: created.id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDepartmentDto(created);
}

export async function updateDepartment(
  id: bigint,
  input: UpdateDepartmentInput,
  user: AuthUser,
  request: NextRequest,
): Promise<DepartmentDto> {
  const existing = await prisma.departments.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Department not found");

  if (input.code && input.code !== existing.department_code) {
    if (await prisma.departments.findUnique({ where: { department_code: input.code } })) {
      throw errors.conflict("Department code already exists");
    }
  }
  if (input.name && input.name !== existing.name) {
    if (await prisma.departments.findUnique({ where: { name: input.name } })) {
      throw errors.conflict("Department name already exists");
    }
  }
  if (input.managerId != null) await assertActiveManager(input.managerId);

  let managerChanged = false;
  if (input.managerId !== undefined) {
    const newManagerId = input.managerId != null ? BigInt(input.managerId) : null;
    managerChanged = newManagerId !== existing.manager_id;
  }

  const updated = await prisma.departments.update({
    where: { id },
    data: {
      ...(input.code !== undefined ? { department_code: input.code } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.managerId !== undefined
        ? { manager_id: input.managerId != null ? BigInt(input.managerId) : null }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
    include: departmentInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "DEPARTMENT",
    targetType: "department",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  if (managerChanged) {
    await writeAuditLog({
      userId: user.id,
      action: "MANAGER_CHANGED",
      module: "DEPARTMENT",
      targetType: "department",
      targetId: id.toString(),
      result: "SUCCESS",
      metadata: { managerId: updated.manager_id?.toString() ?? null },
      request,
    });
  }

  return toDepartmentDto(updated);
}

export async function deactivateDepartment(
  id: bigint,
  user: AuthUser,
  request: NextRequest,
): Promise<DepartmentDto> {
  const existing = await prisma.departments.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Department not found");

  const activeStaffCount = await prisma.staff.count({
    where: { department_id: id, status: { not: "INACTIVE" } },
  });
  if (activeStaffCount > 0) {
    throw new AppError(
      409,
      "DEPARTMENT_HAS_ACTIVE_STAFF",
      "This department cannot be deactivated while active staff are assigned to it.",
    );
  }

  const updated = await prisma.departments.update({
    where: { id },
    data: { status: "INACTIVE" },
    include: departmentInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "DEACTIVATE",
    module: "DEPARTMENT",
    targetType: "department",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDepartmentDto(updated);
}

export async function getDepartmentStaff(id: bigint, query: StaffListQuery) {
  const department = await prisma.departments.findUnique({ where: { id }, select: { id: true } });
  if (!department) throw errors.notFound("Department not found");
  return listStaffByDepartment(id, query);
}
