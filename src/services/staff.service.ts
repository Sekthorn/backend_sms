import type { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { errors } from "@/lib/errors";
import type { AuthUser } from "@/types/auth";
import type { CreateStaffInput, StaffListQuery, UpdateStaffInput } from "@/validators/staff.schema";

const staffInclude = {
  departments_staff_department_idTodepartments: { select: { id: true, name: true } },
  positions: { select: { id: true, title: true } },
} as const;

const staffDetailInclude = {
  ...staffInclude,
  staff: { select: { id: true, employee_id: true, first_name: true, last_name: true } },
  emergency_contacts: { orderBy: { id: "asc" as const } },
  users: { select: { id: true, username: true, email: true, status: true } },
} as const;

interface StaffRow {
  id: bigint;
  employee_id: string;
  first_name: string;
  last_name: string;
  gender: string | null;
  date_of_birth: Date | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  department_id: bigint;
  position_id: bigint;
  hire_date: Date;
  employment_type: string;
  manager_id: bigint | null;
  status: string;
  created_at: Date;
  updated_at: Date;
  departments_staff_department_idTodepartments: { id: bigint; name: string };
  positions: { id: bigint; title: string };
}

interface StaffDetailRow extends StaffRow {
  staff: { id: bigint; employee_id: string; first_name: string; last_name: string } | null;
  emergency_contacts: {
    id: bigint;
    name: string;
    relationship: string;
    phone: string;
    email: string | null;
    address: string | null;
    is_primary: boolean;
  }[];
  users: { id: bigint; username: string; email: string; status: string }[];
}

export interface StaffDto {
  id: bigint;
  employeeId: string;
  firstName: string;
  lastName: string;
  gender: string | null;
  dateOfBirth: Date | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  departmentId: bigint;
  positionId: bigint;
  hireDate: Date;
  employmentType: string;
  managerId: bigint | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  department: { id: bigint; name: string };
  position: { id: bigint; title: string };
}

export interface StaffDetailDto extends StaffDto {
  manager: { id: bigint; employeeId: string; firstName: string; lastName: string } | null;
  emergencyContacts: {
    id: bigint;
    name: string;
    relationship: string;
    phone: string;
    email: string | null;
    address: string | null;
    isPrimary: boolean;
  }[];
  user: { id: bigint; username: string; email: string; status: string } | null;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function toStaffDto(row: StaffRow): StaffDto {
  return {
    id: row.id,
    employeeId: row.employee_id,
    firstName: row.first_name,
    lastName: row.last_name,
    gender: row.gender,
    dateOfBirth: row.date_of_birth,
    phone: row.phone,
    email: row.email,
    address: row.address,
    departmentId: row.department_id,
    positionId: row.position_id,
    hireDate: row.hire_date,
    employmentType: row.employment_type,
    managerId: row.manager_id,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    department: {
      id: row.departments_staff_department_idTodepartments.id,
      name: row.departments_staff_department_idTodepartments.name,
    },
    position: { id: row.positions.id, title: row.positions.title },
  };
}

function toStaffDetailDto(row: StaffDetailRow): StaffDetailDto {
  return {
    ...toStaffDto(row),
    manager: row.staff
      ? {
          id: row.staff.id,
          employeeId: row.staff.employee_id,
          firstName: row.staff.first_name,
          lastName: row.staff.last_name,
        }
      : null,
    emergencyContacts: row.emergency_contacts.map((c) => ({
      id: c.id,
      name: c.name,
      relationship: c.relationship,
      phone: c.phone,
      email: c.email,
      address: c.address,
      isPrimary: c.is_primary,
    })),
    user: row.users.length
      ? {
          id: row.users[0].id,
          username: row.users[0].username,
          email: row.users[0].email,
          status: row.users[0].status,
        }
      : null,
  };
}

const SORTABLE: Record<string, string> = {
  employeeId: "employee_id",
  firstName: "first_name",
  lastName: "last_name",
  hireDate: "hire_date",
  createdAt: "created_at",
  status: "status",
};

function buildStaffSearchCondition(search: string): Prisma.staffWhereInput {
  const term = search.trim();
  const tokens = term.split(/\s+/).filter(Boolean);
  const nameConditions: Prisma.staffWhereInput[] = tokens.map((token) => ({
    OR: [
      { first_name: { contains: token } },
      { last_name: { contains: token } },
    ],
  }));

  return {
    OR: [
      { employee_id: { contains: term } },
      { email: { contains: term } },
      { phone: { contains: term } },
      { AND: nameConditions },
    ],
  };
}

async function runStaffQuery(
  baseConditions: Prisma.staffWhereInput[],
  query: StaffListQuery,
): Promise<{ data: StaffDto[]; pagination: Pagination }> {
  const conditions = [...baseConditions];

  if (query.search) conditions.push(buildStaffSearchCondition(query.search));
  if (query.status) conditions.push({ status: query.status });
  if (query.hireDateFrom || query.hireDateTo) {
    conditions.push({
      hire_date: {
        ...(query.hireDateFrom ? { gte: query.hireDateFrom } : {}),
        ...(query.hireDateTo ? { lte: query.hireDateTo } : {}),
      },
    });
  }

  const where: Prisma.staffWhereInput = conditions.length ? { AND: conditions } : {};
  const orderBy = { [SORTABLE[query.sortBy]]: query.sortOrder } as Prisma.staffOrderByWithRelationInput;

  const [total, rows] = await Promise.all([
    prisma.staff.count({ where }),
    prisma.staff.findMany({
      where,
      include: staffInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  const totalPages = Math.ceil(total / query.limit);

  return {
    data: rows.map(toStaffDto),
    pagination: { page: query.page, limit: query.limit, total, totalPages },
  };
}

export async function listStaff(
  query: StaffListQuery,
  user: AuthUser,
): Promise<{ data: StaffDto[]; pagination: Pagination }> {
  const baseConditions: Prisma.staffWhereInput[] = [];

  if (user.roleName === "Staff") {
    if (!user.staffId) {
      return {
        data: [],
        pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
      };
    }
    baseConditions.push({ id: user.staffId });
  }

  if (query.departmentId !== undefined) baseConditions.push({ department_id: BigInt(query.departmentId) });
  if (query.positionId !== undefined) baseConditions.push({ position_id: BigInt(query.positionId) });

  return runStaffQuery(baseConditions, query);
}

export async function listStaffByDepartment(
  departmentId: bigint,
  query: StaffListQuery,
): Promise<{ data: StaffDto[]; pagination: Pagination }> {
  return runStaffQuery([{ department_id: departmentId }], query);
}

export async function listStaffByPosition(
  positionId: bigint,
  query: StaffListQuery,
): Promise<{ data: StaffDto[]; pagination: Pagination }> {
  return runStaffQuery([{ position_id: positionId }], query);
}

export async function getStaff(id: bigint, user: AuthUser): Promise<StaffDetailDto> {
  if (user.roleName === "Staff" && id !== user.staffId) {
    throw errors.forbidden("You can only access your own staff record");
  }
  const row = await prisma.staff.findUnique({ where: { id }, include: staffDetailInclude });
  if (!row) throw errors.notFound("Staff not found");
  return toStaffDetailDto(row);
}

async function assertDepartmentAndPosition(departmentId: number, positionId: number): Promise<void> {
  const department = await prisma.departments.findUnique({ where: { id: BigInt(departmentId) } });
  if (!department) throw errors.validation("Department does not exist");

  const position = await prisma.positions.findUnique({ where: { id: BigInt(positionId) } });
  if (!position) throw errors.validation("Position does not exist");
  if (position.department_id !== BigInt(departmentId)) {
    throw errors.validation("Position does not belong to the selected department");
  }
}

export async function createStaff(
  input: CreateStaffInput,
  user: AuthUser,
  request: NextRequest,
): Promise<StaffDto> {
  if (await prisma.staff.findUnique({ where: { employee_id: input.employeeId } })) {
    await writeAuditLog({
      userId: user.id,
      action: "CREATE",
      module: "STAFF",
      result: "FAILURE",
      metadata: { employeeId: input.employeeId, reason: "duplicate_employee_id" },
      request,
    });
    throw errors.conflict("Employee ID already exists");
  }

  if (input.email) {
    if (await prisma.staff.findUnique({ where: { email: input.email } })) {
      await writeAuditLog({
        userId: user.id,
        action: "CREATE",
        module: "STAFF",
        result: "FAILURE",
        metadata: { email: input.email, reason: "duplicate_email" },
        request,
      });
      throw errors.conflict("Email already exists");
    }
  }

  await assertDepartmentAndPosition(input.departmentId, input.positionId);

  if (input.managerId != null) {
    const manager = await prisma.staff.findUnique({ where: { id: BigInt(input.managerId) } });
    if (!manager) throw errors.validation("Manager does not exist");
  }

  const created = await prisma.$transaction(async (tx) => {
    const staff = await tx.staff.create({
      data: {
        employee_id: input.employeeId,
        first_name: input.firstName,
        last_name: input.lastName,
        gender: input.gender ?? null,
        date_of_birth: input.dateOfBirth ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
        department_id: BigInt(input.departmentId),
        position_id: BigInt(input.positionId),
        hire_date: input.hireDate,
        employment_type: input.employmentType ?? "FULL_TIME",
        manager_id: input.managerId != null ? BigInt(input.managerId) : null,
        status: input.status ?? "ACTIVE",
      },
      include: staffInclude,
    });

    if (input.emergencyContacts?.length) {
      for (const contact of input.emergencyContacts) {
        await tx.emergency_contacts.create({
          data: {
            staff_id: staff.id,
            name: contact.name,
            relationship: contact.relationship,
            phone: contact.phone,
            email: contact.email ?? null,
            address: contact.address ?? null,
            is_primary: contact.isPrimary ?? false,
          },
        });
      }
    }

    return staff;
  });

  await writeAuditLog({
    userId: user.id,
    action: "CREATE",
    module: "STAFF",
    targetType: "staff",
    targetId: created.id.toString(),
    result: "SUCCESS",
    request,
  });

  return toStaffDto(created);
}

export async function updateStaff(
  id: bigint,
  input: UpdateStaffInput,
  user: AuthUser,
  request: NextRequest,
): Promise<StaffDto> {
  const existing = await prisma.staff.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Staff not found");

  if (input.employeeId && input.employeeId !== existing.employee_id) {
    if (await prisma.staff.findUnique({ where: { employee_id: input.employeeId } })) {
      await writeAuditLog({
        userId: user.id,
        action: "UPDATE",
        module: "STAFF",
        targetType: "staff",
        targetId: id.toString(),
        result: "FAILURE",
        metadata: { employeeId: input.employeeId, reason: "duplicate_employee_id" },
        request,
      });
      throw errors.conflict("Employee ID already exists");
    }
  }
  if (input.email && input.email !== existing.email) {
    if (await prisma.staff.findUnique({ where: { email: input.email } })) {
      await writeAuditLog({
        userId: user.id,
        action: "UPDATE",
        module: "STAFF",
        targetType: "staff",
        targetId: id.toString(),
        result: "FAILURE",
        metadata: { email: input.email, reason: "duplicate_email" },
        request,
      });
      throw errors.conflict("Email already exists");
    }
  }

  if (input.departmentId !== undefined || input.positionId !== undefined) {
    const departmentId = input.departmentId ?? Number(existing.department_id);
    const positionId = input.positionId ?? Number(existing.position_id);
    await assertDepartmentAndPosition(departmentId, positionId);
  }

  if (input.managerId != null) {
    const manager = await prisma.staff.findUnique({ where: { id: BigInt(input.managerId) } });
    if (!manager) throw errors.validation("Manager does not exist");
  }

  const updated = await prisma.staff.update({
    where: { id },
    data: {
      ...(input.employeeId !== undefined ? { employee_id: input.employeeId } : {}),
      ...(input.firstName !== undefined ? { first_name: input.firstName } : {}),
      ...(input.lastName !== undefined ? { last_name: input.lastName } : {}),
      ...(input.gender !== undefined ? { gender: input.gender } : {}),
      ...(input.dateOfBirth !== undefined ? { date_of_birth: input.dateOfBirth } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.departmentId !== undefined ? { department_id: BigInt(input.departmentId) } : {}),
      ...(input.positionId !== undefined ? { position_id: BigInt(input.positionId) } : {}),
      ...(input.hireDate !== undefined ? { hire_date: input.hireDate } : {}),
      ...(input.employmentType !== undefined ? { employment_type: input.employmentType } : {}),
      ...(input.managerId !== undefined
        ? { manager_id: input.managerId != null ? BigInt(input.managerId) : null }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
    include: staffInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "STAFF",
    targetType: "staff",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toStaffDto(updated);
}

export async function deactivateStaff(
  id: bigint,
  user: AuthUser,
  request: NextRequest,
): Promise<StaffDto> {
  const existing = await prisma.staff.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Staff not found");

  if (user.staffId != null && user.staffId === id) {
    throw errors.forbidden("You cannot deactivate your own account");
  }

  const updated = await prisma.staff.update({
    where: { id },
    data: { status: "INACTIVE" },
    include: staffInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "DEACTIVATE",
    module: "STAFF",
    targetType: "staff",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toStaffDto(updated);
}
