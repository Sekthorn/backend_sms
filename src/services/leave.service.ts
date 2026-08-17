import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { AppError, errors } from "@/lib/errors";
import type { AuthUser } from "@/types/auth";
import type {
  CreateLeaveInput,
  LeaveListQuery,
  LeaveSummaryQuery,
  UpdateLeaveInput,
} from "@/validators/leave.schema";

const leaveInclude = {
  staff: {
    select: {
      id: true,
      employee_id: true,
      first_name: true,
      last_name: true,
      departments_staff_department_idTodepartments: { select: { id: true, name: true } },
      positions: { select: { id: true, title: true } },
    },
  },
  leave_types: { select: { id: true, name: true } },
  users: { select: { id: true, username: true } },
} as const;

interface LeaveRow {
  id: bigint;
  request_number: string;
  staff_id: bigint;
  leave_type_id: bigint;
  start_date: Date;
  end_date: Date;
  number_of_days: Prisma.Decimal;
  reason: string | null;
  status: string;
  approved_by: bigint | null;
  approved_at: Date | null;
  rejection_reason: string | null;
  created_at: Date;
  updated_at: Date;
  staff: {
    id: bigint;
    employee_id: string;
    first_name: string;
    last_name: string;
    departments_staff_department_idTodepartments: { id: bigint; name: string };
    positions: { id: bigint; title: string };
  };
  leave_types: { id: bigint; name: string };
  users: { id: bigint; username: string } | null;
}

export interface LeaveDto {
  id: bigint;
  requestNumber: string;
  staffId: bigint;
  leaveTypeId: bigint;
  startDate: Date;
  endDate: Date;
  numberOfDays: number;
  reason: string | null;
  status: string;
  approvedBy: bigint | null;
  approvedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  staff: { id: bigint; employeeId: string; firstName: string; lastName: string };
  department: { id: bigint; name: string };
  position: { id: bigint; title: string };
  leaveType: { id: bigint; name: string };
  approver: { id: bigint; username: string } | null;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface LeaveSummary {
  pending: number;
  approved: number;
  rejected: number;
  onLeaveToday: number;
  totalRequests: number;
}

export interface LeaveBalance {
  leaveTypeId: bigint;
  leaveTypeName: string;
  allocated: number;
  used: number;
  remaining: number;
}

function toDto(row: LeaveRow): LeaveDto {
  return {
    id: row.id,
    requestNumber: row.request_number,
    staffId: row.staff_id,
    leaveTypeId: row.leave_type_id,
    startDate: row.start_date,
    endDate: row.end_date,
    numberOfDays: row.number_of_days.toNumber(),
    reason: row.reason,
    status: row.status,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    rejectionReason: row.rejection_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    staff: {
      id: row.staff.id,
      employeeId: row.staff.employee_id,
      firstName: row.staff.first_name,
      lastName: row.staff.last_name,
    },
    department: {
      id: row.staff.departments_staff_department_idTodepartments.id,
      name: row.staff.departments_staff_department_idTodepartments.name,
    },
    position: { id: row.staff.positions.id, title: row.staff.positions.title },
    leaveType: { id: row.leave_types.id, name: row.leave_types.name },
    approver: row.users ? { id: row.users.id, username: row.users.username } : null,
  };
}

function normalizeDate(d: Date): Date {
  const copy = new Date(d);
  copy.setUTCHours(0, 0, 0, 0);
  return copy;
}

function todayDate(): Date {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return new Date(`${y}-${m}-${d}`);
}

function generateRequestNumber(): string {
  const year = new Date().getFullYear();
  return `LR-${year}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

function computeDays(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
}

async function assertActiveStaff(staffId: bigint): Promise<void> {
  const staff = await prisma.staff.findUnique({ where: { id: staffId } });
  if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Staff not found");
  if (staff.status === "INACTIVE") {
    throw new AppError(422, "STAFF_INACTIVE", "Staff is inactive and cannot request leave");
  }
}

async function assertActiveLeaveType(leaveTypeId: number): Promise<void> {
  const leaveType = await prisma.leave_types.findUnique({ where: { id: BigInt(leaveTypeId) } });
  if (!leaveType) throw new AppError(404, "LEAVE_TYPE_NOT_FOUND", "Leave type not found");
  if (leaveType.status !== "ACTIVE") {
    throw new AppError(422, "LEAVE_TYPE_INACTIVE", "Leave type is inactive");
  }
}

async function assertNoOverlap(
  staffId: bigint,
  startDate: Date,
  endDate: Date,
  excludeId?: bigint,
): Promise<void> {
  const overlapping = await prisma.leave_requests.findFirst({
    where: {
      staff_id: staffId,
      status: { in: ["PENDING", "APPROVED"] },
      start_date: { lte: endDate },
      end_date: { gte: startDate },
      ...(excludeId !== undefined ? { id: { not: excludeId } } : {}),
    },
  });
  if (overlapping) {
    throw new AppError(
      409,
      "LEAVE_OVERLAP",
      "The employee already has a pending or approved leave request during this period.",
    );
  }
}

function buildSearchCondition(search: string): Prisma.leave_requestsWhereInput {
  const term = search.trim();
  const tokens = term.split(/\s+/).filter(Boolean);
  return {
    OR: [
      { request_number: { contains: term } },
      { staff: { employee_id: { contains: term } } },
      { staff: { email: { contains: term } } },
      { leave_types: { name: { contains: term } } },
      {
        AND: tokens.map((token) => ({
          staff: { OR: [{ first_name: { contains: token } }, { last_name: { contains: token } }] },
        })),
      },
    ],
  };
}

const SORTABLE: Record<string, string> = {
  createdAt: "created_at",
  startDate: "start_date",
  endDate: "end_date",
  status: "status",
  numberOfDays: "number_of_days",
};

async function runLeaveQuery(
  baseConditions: Prisma.leave_requestsWhereInput[],
  query: LeaveListQuery,
): Promise<{ data: LeaveDto[]; pagination: Pagination }> {
  const conditions = [...baseConditions];

  if (query.search) conditions.push(buildSearchCondition(query.search));
  if (query.departmentId !== undefined) {
    conditions.push({ staff: { department_id: BigInt(query.departmentId) } });
  }
  if (query.leaveTypeId !== undefined) conditions.push({ leave_type_id: BigInt(query.leaveTypeId) });
  if (query.status) conditions.push({ status: query.status });
  if (query.startDate) conditions.push({ start_date: { gte: normalizeDate(query.startDate) } });
  if (query.endDate) conditions.push({ end_date: { lte: normalizeDate(query.endDate) } });

  const where: Prisma.leave_requestsWhereInput = conditions.length ? { AND: conditions } : {};
  const orderBy = {
    [SORTABLE[query.sortBy]]: query.sortOrder,
  } as Prisma.leave_requestsOrderByWithRelationInput;

  const [total, rows] = await Promise.all([
    prisma.leave_requests.count({ where }),
    prisma.leave_requests.findMany({
      where,
      include: leaveInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    data: rows.map(toDto),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function listLeave(
  query: LeaveListQuery,
  user: AuthUser,
): Promise<{ data: LeaveDto[]; pagination: Pagination }> {
  const baseConditions: Prisma.leave_requestsWhereInput[] = [];

  if (user.roleName === "Staff") {
    if (!user.staffId) {
      return {
        data: [],
        pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
      };
    }
    baseConditions.push({ staff_id: user.staffId });
  } else if (query.staffId !== undefined) {
    baseConditions.push({ staff_id: BigInt(query.staffId) });
  }

  return runLeaveQuery(baseConditions, query);
}

export async function listLeaveByStaff(
  staffId: bigint,
  query: LeaveListQuery,
): Promise<{ data: LeaveDto[]; pagination: Pagination }> {
  return runLeaveQuery([{ staff_id: staffId }], query);
}

export async function getLeave(id: bigint, user: AuthUser): Promise<LeaveDto> {
  const row = await prisma.leave_requests.findUnique({ where: { id }, include: leaveInclude });
  if (!row) throw errors.notFound("Leave request not found");

  if (user.roleName === "Staff" && row.staff_id !== user.staffId) {
    throw errors.forbidden("You can only access your own leave requests");
  }
  return toDto(row);
}

export async function createLeave(
  input: CreateLeaveInput,
  user: AuthUser,
  request: NextRequest,
): Promise<LeaveDto> {
  const staffId = user.roleName === "Staff" ? user.staffId : BigInt(input.staffId);
  if (!staffId) throw errors.forbidden("No staff record linked to your account");

  await assertActiveStaff(staffId);
  await assertActiveLeaveType(input.leaveTypeId);

  const startDate = normalizeDate(input.startDate);
  const endDate = normalizeDate(input.endDate);
  if (endDate < startDate) {
    throw new AppError(422, "INVALID_DATE_RANGE", "End date cannot be before start date.");
  }

  const numberOfDays = input.numberOfDays ?? computeDays(startDate, endDate);

  await assertNoOverlap(staffId, startDate, endDate);

  const created = await prisma.leave_requests.create({
    data: {
      request_number: generateRequestNumber(),
      staff_id: staffId,
      leave_type_id: BigInt(input.leaveTypeId),
      start_date: startDate,
      end_date: endDate,
      number_of_days: numberOfDays,
      reason: input.reason ?? null,
      status: "PENDING",
    },
    include: leaveInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "CREATE",
    module: "LEAVE",
    targetType: "leave_request",
    targetId: created.id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(created);
}

export async function updateLeave(
  id: bigint,
  input: UpdateLeaveInput,
  user: AuthUser,
  request: NextRequest,
): Promise<LeaveDto> {
  const existing = await prisma.leave_requests.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Leave request not found");

  if (existing.staff_id !== user.staffId) {
    throw errors.forbidden("You can only edit your own leave requests");
  }
  if (existing.status !== "PENDING") {
    throw new AppError(409, "LEAVE_NOT_EDITABLE", "This leave request can no longer be modified.");
  }

  if (input.leaveTypeId !== undefined) await assertActiveLeaveType(input.leaveTypeId);

  const startDate = input.startDate ? normalizeDate(input.startDate) : existing.start_date;
  const endDate = input.endDate ? normalizeDate(input.endDate) : existing.end_date;
  if (endDate < startDate) {
    throw new AppError(422, "INVALID_DATE_RANGE", "End date cannot be before start date.");
  }

  const numberOfDays =
    input.numberOfDays ?? (input.startDate || input.endDate ? computeDays(startDate, endDate) : undefined);

  await assertNoOverlap(existing.staff_id, startDate, endDate, id);

  const updated = await prisma.leave_requests.update({
    where: { id },
    data: {
      ...(input.leaveTypeId !== undefined ? { leave_type_id: BigInt(input.leaveTypeId) } : {}),
      ...(input.startDate !== undefined ? { start_date: startDate } : {}),
      ...(input.endDate !== undefined ? { end_date: endDate } : {}),
      ...(numberOfDays !== undefined ? { number_of_days: numberOfDays } : {}),
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
    },
    include: leaveInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "LEAVE",
    targetType: "leave_request",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}

export async function approveLeave(
  id: bigint,
  user: AuthUser,
  request: NextRequest,
): Promise<LeaveDto> {
  const existing = await prisma.leave_requests.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Leave request not found");

  if (user.staffId && existing.staff_id === user.staffId) {
    throw errors.forbidden("You cannot approve your own leave request");
  }

  if (existing.status === "APPROVED") {
    throw new AppError(409, "LEAVE_ALREADY_APPROVED", "Leave request is already approved");
  }
  if (existing.status === "REJECTED") {
    throw new AppError(409, "LEAVE_ALREADY_REJECTED", "Leave request is already rejected");
  }
  if (existing.status === "CANCELLED") {
    throw new AppError(409, "LEAVE_ALREADY_CANCELLED", "Leave request is already cancelled");
  }

  await assertNoOverlap(existing.staff_id, existing.start_date, existing.end_date, id);

  const updated = await prisma.leave_requests.update({
    where: { id },
    data: { status: "APPROVED", approved_by: user.id, approved_at: new Date() },
    include: leaveInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "APPROVE",
    module: "LEAVE",
    targetType: "leave_request",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}

export async function rejectLeave(
  id: bigint,
  reason: string,
  user: AuthUser,
  request: NextRequest,
): Promise<LeaveDto> {
  const existing = await prisma.leave_requests.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Leave request not found");

  if (user.staffId && existing.staff_id === user.staffId) {
    throw errors.forbidden("You cannot reject your own leave request");
  }

  if (existing.status === "APPROVED") {
    throw new AppError(409, "LEAVE_ALREADY_APPROVED", "Leave request is already approved");
  }
  if (existing.status === "REJECTED") {
    throw new AppError(409, "LEAVE_ALREADY_REJECTED", "Leave request is already rejected");
  }
  if (existing.status === "CANCELLED") {
    throw new AppError(409, "LEAVE_ALREADY_CANCELLED", "Leave request is already cancelled");
  }

  const updated = await prisma.leave_requests.update({
    where: { id },
    data: {
      status: "REJECTED",
      rejection_reason: reason,
      approved_by: user.id,
      approved_at: new Date(),
    },
    include: leaveInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "REJECT",
    module: "LEAVE",
    targetType: "leave_request",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}

export async function cancelLeave(
  id: bigint,
  user: AuthUser,
  request: NextRequest,
): Promise<LeaveDto> {
  const existing = await prisma.leave_requests.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Leave request not found");

  if (existing.staff_id !== user.staffId) {
    throw errors.forbidden("You can only cancel your own leave requests");
  }
  if (existing.status === "CANCELLED") {
    throw new AppError(409, "LEAVE_ALREADY_CANCELLED", "Leave request is already cancelled");
  }
  if (existing.status === "REJECTED") {
    throw new AppError(409, "LEAVE_ALREADY_REJECTED", "Leave request is already rejected");
  }

  const updated = await prisma.leave_requests.update({
    where: { id },
    data: { status: "CANCELLED" },
    include: leaveInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "CANCEL",
    module: "LEAVE",
    targetType: "leave_request",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}

export async function getLeaveSummary(query: LeaveSummaryQuery): Promise<LeaveSummary> {
  const baseConditions: Prisma.leave_requestsWhereInput[] = [];
  if (query.leaveTypeId !== undefined) {
    baseConditions.push({ leave_type_id: BigInt(query.leaveTypeId) });
  }
  if (query.departmentId !== undefined) {
    baseConditions.push({ staff: { department_id: BigInt(query.departmentId) } });
  }

  const statusConditions = [...baseConditions];
  if (query.status) statusConditions.push({ status: query.status });
  const statusWhere: Prisma.leave_requestsWhereInput = statusConditions.length
    ? { AND: statusConditions }
    : {};

  const grouped = await prisma.leave_requests.groupBy({
    by: ["status"],
    _count: { _all: true },
    where: statusWhere,
  });

  const counts = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
  let totalRequests = 0;
  for (const g of grouped) {
    totalRequests += g._count._all;
    if (g.status === "PENDING") counts.pending = g._count._all;
    else if (g.status === "APPROVED") counts.approved = g._count._all;
    else if (g.status === "REJECTED") counts.rejected = g._count._all;
    else if (g.status === "CANCELLED") counts.cancelled = g._count._all;
  }

  const date = query.date ? normalizeDate(query.date) : todayDate();
  const onLeave = await prisma.leave_requests.groupBy({
    by: ["staff_id"],
    where: {
      AND: [
        ...baseConditions,
        { status: "APPROVED" },
        { start_date: { lte: date } },
        { end_date: { gte: date } },
      ],
    },
  });

  return {
    pending: counts.pending,
    approved: counts.approved,
    rejected: counts.rejected,
    onLeaveToday: onLeave.length,
    totalRequests,
  };
}

export async function getEmployeeLeaveHistory(
  staffId: bigint,
  query: LeaveListQuery,
  user: AuthUser,
): Promise<{ data: LeaveDto[]; pagination: Pagination; balance: LeaveBalance[] }> {
  if (user.roleName === "Staff" && staffId !== user.staffId) {
    throw errors.forbidden("You can only access your own leave history");
  }

  const staff = await prisma.staff.findUnique({ where: { id: staffId }, select: { id: true } });
  if (!staff) throw errors.notFound("Staff not found");

  const [result, balance] = await Promise.all([
    listLeaveByStaff(staffId, query),
    getLeaveBalance(staffId),
  ]);

  return { ...result, balance };
}

export async function getLeaveBalance(staffId: bigint): Promise<LeaveBalance[]> {
  const types = await prisma.leave_types.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, name: true, default_days: true },
    orderBy: { id: "asc" },
  });

  const usedByType = await prisma.leave_requests.groupBy({
    by: ["leave_type_id"],
    _sum: { number_of_days: true },
    where: { staff_id: staffId, status: "APPROVED" },
  });
  const usedMap = new Map(
    usedByType.map((u) => [u.leave_type_id.toString(), u._sum.number_of_days?.toNumber() ?? 0]),
  );

  return types.map((t) => {
    const allocated = t.default_days.toNumber();
    const used = usedMap.get(t.id.toString()) ?? 0;
    return {
      leaveTypeId: t.id,
      leaveTypeName: t.name,
      allocated,
      used,
      remaining: Math.max(0, allocated - used),
    };
  });
}
