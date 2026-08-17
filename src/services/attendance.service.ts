import type { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { AppError, errors } from "@/lib/errors";
import type { AuthUser } from "@/types/auth";
import type {
  AttendanceListQuery,
  AttendanceSummaryQuery,
  CheckInInput,
  CheckOutInput,
  CreateAttendanceInput,
  StaffAttendanceQuery,
  UpdateAttendanceInput,
} from "@/validators/attendance.schema";

const attendanceInclude = {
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
} as const;

interface AttendanceRow {
  id: bigint;
  staff_id: bigint;
  attendance_date: Date;
  check_in: Date | null;
  check_out: Date | null;
  status: string;
  remarks: string | null;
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
}

export interface AttendanceDto {
  id: bigint;
  staffId: bigint;
  attendanceDate: Date;
  checkIn: Date | null;
  checkOut: Date | null;
  status: string;
  remarks: string | null;
  createdAt: Date;
  updatedAt: Date;
  staff: { id: bigint; employeeId: string; firstName: string; lastName: string };
  department: { id: bigint; name: string };
  position: { id: bigint; title: string };
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AttendanceSummary {
  present: number;
  late: number;
  absent: number;
  leave: number;
  total: number;
}

function toDto(row: AttendanceRow): AttendanceDto {
  return {
    id: row.id,
    staffId: row.staff_id,
    attendanceDate: row.attendance_date,
    checkIn: row.check_in,
    checkOut: row.check_out,
    status: row.status,
    remarks: row.remarks,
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

async function assertActiveStaff(staffId: bigint): Promise<void> {
  const staff = await prisma.staff.findUnique({ where: { id: staffId } });
  if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Staff not found");
  if (staff.status === "INACTIVE") {
    throw new AppError(422, "STAFF_INACTIVE", "Staff is inactive and cannot receive attendance");
  }
}

function buildAttendanceSearchCondition(search: string): Prisma.attendanceWhereInput {
  const term = search.trim();
  const tokens = term.split(/\s+/).filter(Boolean);
  return {
    OR: [
      { staff: { employee_id: { contains: term } } },
      { staff: { email: { contains: term } } },
      {
        AND: tokens.map((token) => ({
          staff: { OR: [{ first_name: { contains: token } }, { last_name: { contains: token } }] },
        })),
      },
    ],
  };
}

const SORTABLE: Record<string, { field: string; relation?: "staff" }> = {
  attendanceDate: { field: "attendance_date" },
  checkIn: { field: "check_in" },
  checkOut: { field: "check_out" },
  status: { field: "status" },
  createdAt: { field: "created_at" },
  employeeId: { field: "employee_id", relation: "staff" },
  firstName: { field: "first_name", relation: "staff" },
  lastName: { field: "last_name", relation: "staff" },
};

function buildOrderBy(query: AttendanceListQuery): Prisma.attendanceOrderByWithRelationInput {
  const sort = SORTABLE[query.sortBy];
  return sort.relation
    ? ({ [sort.relation]: { [sort.field]: query.sortOrder } } as Prisma.attendanceOrderByWithRelationInput)
    : ({ [sort.field]: query.sortOrder } as Prisma.attendanceOrderByWithRelationInput);
}

export async function listAttendance(
  query: AttendanceListQuery,
  user: AuthUser,
): Promise<{ data: AttendanceDto[]; pagination: Pagination }> {
  const conditions: Prisma.attendanceWhereInput[] = [];

  if (user.roleName === "Staff") {
    if (!user.staffId) {
      return {
        data: [],
        pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
      };
    }
    conditions.push({ staff_id: user.staffId });
  } else if (query.staffId !== undefined) {
    conditions.push({ staff_id: BigInt(query.staffId) });
  }

  if (query.search) conditions.push(buildAttendanceSearchCondition(query.search));
  if (query.departmentId !== undefined) {
    conditions.push({ staff: { department_id: BigInt(query.departmentId) } });
  }
  if (query.status) conditions.push({ status: query.status });
  if (query.date) conditions.push({ attendance_date: normalizeDate(query.date) });
  if (query.dateFrom || query.dateTo) {
    conditions.push({
      attendance_date: {
        ...(query.dateFrom ? { gte: normalizeDate(query.dateFrom) } : {}),
        ...(query.dateTo ? { lte: normalizeDate(query.dateTo) } : {}),
      },
    });
  }

  const where: Prisma.attendanceWhereInput = conditions.length ? { AND: conditions } : {};
  const orderBy = buildOrderBy(query);

  const [total, rows] = await Promise.all([
    prisma.attendance.count({ where }),
    prisma.attendance.findMany({
      where,
      include: attendanceInclude,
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

export async function getAttendance(id: bigint, user: AuthUser): Promise<AttendanceDto> {
  const row = await prisma.attendance.findUnique({ where: { id }, include: attendanceInclude });
  if (!row) throw errors.notFound("Attendance not found");

  if (user.roleName === "Staff" && row.staff_id !== user.staffId) {
    throw errors.forbidden("You can only access your own attendance");
  }
  return toDto(row);
}

export async function createAttendance(
  input: CreateAttendanceInput,
  user: AuthUser,
  request: NextRequest,
): Promise<AttendanceDto> {
  const staffId = user.roleName === "Staff" ? user.staffId : BigInt(input.staffId);
  if (!staffId) throw errors.forbidden("No staff record linked to your account");

  await assertActiveStaff(staffId);

  const attendanceDate = normalizeDate(input.attendanceDate);

  const duplicate = await prisma.attendance.findUnique({
    where: { staff_id_attendance_date: { staff_id: staffId, attendance_date: attendanceDate } },
  });
  if (duplicate) {
    await writeAuditLog({
      userId: user.id,
      action: "CREATE",
      module: "ATTENDANCE",
      result: "FAILURE",
      metadata: { staffId: staffId.toString(), reason: "duplicate" },
      request,
    });
    throw new AppError(
      409,
      "ATTENDANCE_ALREADY_EXISTS",
      "Attendance already exists for this employee on this date.",
    );
  }

  if (input.checkIn && input.checkOut && input.checkOut < input.checkIn) {
    throw new AppError(422, "INVALID_ATTENDANCE_TIME", "Check-out cannot be before check-in");
  }

  const created = await prisma.attendance.create({
    data: {
      staff_id: staffId,
      attendance_date: attendanceDate,
      check_in: input.checkIn ?? null,
      check_out: input.checkOut ?? null,
      status: input.status ?? "PRESENT",
      remarks: input.remarks ?? null,
    },
    include: attendanceInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "CREATE",
    module: "ATTENDANCE",
    targetType: "attendance",
    targetId: created.id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(created);
}

export async function updateAttendance(
  id: bigint,
  input: UpdateAttendanceInput,
  user: AuthUser,
  request: NextRequest,
): Promise<AttendanceDto> {
  const existing = await prisma.attendance.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Attendance not found");

  if (user.roleName === "Staff" && existing.staff_id !== user.staffId) {
    throw errors.forbidden("You can only update your own attendance");
  }

  const checkIn = input.checkIn !== undefined ? input.checkIn : existing.check_in;
  const checkOut = input.checkOut !== undefined ? input.checkOut : existing.check_out;
  if (checkIn && checkOut && checkOut < checkIn) {
    throw new AppError(422, "INVALID_ATTENDANCE_TIME", "Check-out cannot be before check-in");
  }

  if (input.attendanceDate !== undefined) {
    const newDate = normalizeDate(input.attendanceDate);
    const duplicate = await prisma.attendance.findFirst({
      where: {
        staff_id: existing.staff_id,
        attendance_date: newDate,
        id: { not: id },
      },
    });
    if (duplicate) {
      throw new AppError(
        409,
        "ATTENDANCE_ALREADY_EXISTS",
        "Attendance already exists for this employee on this date.",
      );
    }
  }

  const updated = await prisma.attendance.update({
    where: { id },
    data: {
      ...(input.attendanceDate !== undefined
        ? { attendance_date: normalizeDate(input.attendanceDate) }
        : {}),
      ...(input.checkIn !== undefined ? { check_in: input.checkIn } : {}),
      ...(input.checkOut !== undefined ? { check_out: input.checkOut } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.remarks !== undefined ? { remarks: input.remarks } : {}),
    },
    include: attendanceInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "ATTENDANCE",
    targetType: "attendance",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}

export async function checkIn(
  input: CheckInInput,
  user: AuthUser,
  request: NextRequest,
): Promise<AttendanceDto> {
  const staffId = user.roleName === "Staff" ? user.staffId : BigInt(input.staffId);
  if (!staffId) throw errors.forbidden("No staff record linked to your account");

  await assertActiveStaff(staffId);

  const date = input.date ? normalizeDate(input.date) : todayDate();

  const duplicate = await prisma.attendance.findUnique({
    where: { staff_id_attendance_date: { staff_id: staffId, attendance_date: date } },
  });
  if (duplicate) {
    await writeAuditLog({
      userId: user.id,
      action: "CHECK_IN",
      module: "ATTENDANCE",
      result: "FAILURE",
      metadata: { staffId: staffId.toString(), reason: "duplicate" },
      request,
    });
    throw new AppError(
      409,
      "ATTENDANCE_ALREADY_EXISTS",
      "Attendance already exists for this employee on this date.",
    );
  }

  const created = await prisma.attendance.create({
    data: {
      staff_id: staffId,
      attendance_date: date,
      check_in: new Date(),
      status: "PRESENT",
    },
    include: attendanceInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "CHECK_IN",
    module: "ATTENDANCE",
    targetType: "attendance",
    targetId: created.id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(created);
}

export async function checkOut(
  input: CheckOutInput,
  user: AuthUser,
  request: NextRequest,
): Promise<AttendanceDto> {
  const staffId = user.roleName === "Staff" ? user.staffId : BigInt(input.staffId);
  if (!staffId) throw errors.forbidden("No staff record linked to your account");

  const date = input.date ? normalizeDate(input.date) : todayDate();

  const existing = await prisma.attendance.findUnique({
    where: { staff_id_attendance_date: { staff_id: staffId, attendance_date: date } },
  });
  if (!existing) {
    throw new AppError(
      404,
      "NOT_FOUND",
      "Attendance not found for this employee on this date",
    );
  }
  if (!existing.check_in) {
    throw new AppError(422, "CHECK_IN_REQUIRED", "Check-in is required before check-out");
  }
  if (existing.check_out) {
    await writeAuditLog({
      userId: user.id,
      action: "CHECK_OUT",
      module: "ATTENDANCE",
      result: "FAILURE",
      metadata: { staffId: staffId.toString(), reason: "already_checked_out" },
      request,
    });
    throw new AppError(409, "ALREADY_CHECKED_OUT", "Employee has already checked out");
  }

  // check-out always uses the server's current time, which is inherently >= the
  // check-in captured earlier (comparing the two is fragile because MySQL rounds
  // DATETIME(0) fractional seconds). The check-in/check-out ordering is still
  // validated on manual PATCH (updateAttendance).
  const updated = await prisma.attendance.update({
    where: { id: existing.id },
    data: { check_out: new Date() },
    include: attendanceInclude,
  });

  await writeAuditLog({
    userId: user.id,
    action: "CHECK_OUT",
    module: "ATTENDANCE",
    targetType: "attendance",
    targetId: updated.id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}

export async function getAttendanceSummary(query: AttendanceSummaryQuery): Promise<AttendanceSummary> {
  const conditions: Prisma.attendanceWhereInput[] = [];
  let hasDateFilter = false;

  if (query.date) {
    conditions.push({ attendance_date: normalizeDate(query.date) });
    hasDateFilter = true;
  }
  if (query.dateFrom) {
    conditions.push({ attendance_date: { gte: normalizeDate(query.dateFrom) } });
    hasDateFilter = true;
  }
  if (query.dateTo) {
    conditions.push({ attendance_date: { lte: normalizeDate(query.dateTo) } });
    hasDateFilter = true;
  }
  if (query.departmentId !== undefined) {
    conditions.push({ staff: { department_id: BigInt(query.departmentId) } });
  }
  if (!hasDateFilter) {
    conditions.push({ attendance_date: normalizeDate(todayDate()) });
  }

  const where: Prisma.attendanceWhereInput = conditions.length ? { AND: conditions } : {};

  const grouped = await prisma.attendance.groupBy({
    by: ["status"],
    _count: { _all: true },
    where,
  });

  return summarizeAttendanceGrouped(grouped);
}

function summarizeAttendanceGrouped(
  grouped: { status: string; _count: { _all: number } }[],
): AttendanceSummary {
  const summary: AttendanceSummary = { present: 0, late: 0, absent: 0, leave: 0, total: 0 };
  for (const g of grouped) {
    summary.total += g._count._all;
    if (g.status === "PRESENT") summary.present = g._count._all;
    else if (g.status === "LATE") summary.late = g._count._all;
    else if (g.status === "ABSENT") summary.absent = g._count._all;
    else if (g.status === "LEAVE") summary.leave = g._count._all;
  }
  return summary;
}

export async function getStaffAttendanceSummary(
  staffId: bigint,
  startDate?: Date,
  endDate?: Date,
): Promise<AttendanceSummary> {
  const conditions: Prisma.attendanceWhereInput[] = [{ staff_id: staffId }];
  if (startDate) conditions.push({ attendance_date: { gte: normalizeDate(startDate) } });
  if (endDate) conditions.push({ attendance_date: { lte: normalizeDate(endDate) } });

  const where: Prisma.attendanceWhereInput = { AND: conditions };
  const grouped = await prisma.attendance.groupBy({
    by: ["status"],
    _count: { _all: true },
    where,
  });

  return summarizeAttendanceGrouped(grouped);
}

export async function getStaffAttendance(
  staffId: bigint,
  query: StaffAttendanceQuery,
  user: AuthUser,
): Promise<{ summary: AttendanceSummary; data: AttendanceDto[]; pagination: Pagination }> {
  if (user.roleName === "Staff" && staffId !== user.staffId) {
    throw errors.forbidden("You can only access your own attendance records");
  }

  const staff = await prisma.staff.findUnique({ where: { id: staffId }, select: { id: true } });
  if (!staff) throw errors.notFound("Staff not found");

  const listQuery: AttendanceListQuery = {
    page: query.page,
    limit: query.limit,
    staffId: Number(staffId),
    status: query.status,
    dateFrom: query.startDate,
    dateTo: query.endDate,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
  };

  const [summary, result] = await Promise.all([
    getStaffAttendanceSummary(staffId, query.startDate, query.endDate),
    listAttendance(listQuery, user),
  ]);

  return { summary, data: result.data, pagination: result.pagination };
}
