import type { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { AppError } from "@/lib/errors";
import type { AuthUser } from "@/types/auth";
import type {
  AttendanceReportQuery,
  AttendanceTrendQuery,
  LeaveByTypeQuery,
  LeaveReportQuery,
  ReportType,
  StaffReportQuery,
} from "@/validators/report.schema";
import {
  attendanceReportQuerySchema,
  leaveReportQuerySchema,
  staffReportQuerySchema,
} from "@/validators/report.schema";

// ---------------------------------------------------------------------------
// Date helpers
//
// The database stores date-only columns (DATE) as UTC midnight, and
// `z.coerce.date()` parses "YYYY-MM-DD" to the same representation. We keep
// all boundaries at UTC midnight so inclusive range comparisons behave
// consistently with the rest of the application.
// ---------------------------------------------------------------------------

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

function localDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function currentMonthRange(): { from: Date; to: Date } {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { from, to };
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function assertDateRange(from: Date | undefined, to: Date | undefined): void {
  if (from && to && to < from) {
    throw new AppError(422, "INVALID_DATE_RANGE", "dateFrom must be on or before dateTo");
  }
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function buildStaffSearch(search: string): Prisma.staffWhereInput {
  const term = search.trim();
  const tokens = term.split(/\s+/).filter(Boolean);
  return {
    OR: [
      { employee_id: { contains: term } },
      { email: { contains: term } },
      { phone: { contains: term } },
      {
        AND: tokens.map((token) => ({
          OR: [{ first_name: { contains: token } }, { last_name: { contains: token } }],
        })),
      },
    ],
  };
}

function buildStaffWhere(query: StaffReportQuery): Prisma.staffWhereInput {
  const conditions: Prisma.staffWhereInput[] = [];
  if (query.departmentId !== undefined) conditions.push({ department_id: BigInt(query.departmentId) });
  if (query.positionId !== undefined) conditions.push({ position_id: BigInt(query.positionId) });
  if (query.status) conditions.push({ status: query.status });
  if (query.hireDateFrom || query.hireDateTo) {
    conditions.push({
      hire_date: {
        ...(query.hireDateFrom ? { gte: normalizeDate(query.hireDateFrom) } : {}),
        ...(query.hireDateTo ? { lte: normalizeDate(query.hireDateTo) } : {}),
      },
    });
  }
  if (query.search) conditions.push(buildStaffSearch(query.search));
  return conditions.length ? { AND: conditions } : {};
}

const STAFF_SORTABLE: Record<string, string> = {
  employeeId: "employee_id",
  firstName: "first_name",
  lastName: "last_name",
  hireDate: "hire_date",
  createdAt: "created_at",
  status: "status",
};

const staffReportSelect = {
  id: true,
  employee_id: true,
  first_name: true,
  last_name: true,
  email: true,
  phone: true,
  hire_date: true,
  status: true,
  departments_staff_department_idTodepartments: { select: { name: true } },
  positions: { select: { title: true } },
  staff: { select: { first_name: true, last_name: true } },
} as const;

interface StaffReportRow {
  id: bigint;
  employee_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  hire_date: Date;
  status: string;
  departments_staff_department_idTodepartments: { name: string };
  positions: { title: string };
  staff: { first_name: string; last_name: string } | null;
}

function toStaffReportDto(row: StaffReportRow) {
  return {
    id: row.id,
    employeeId: row.employee_id,
    name: `${row.first_name} ${row.last_name}`.trim(),
    department: row.departments_staff_department_idTodepartments.name,
    position: row.positions.title,
    email: row.email,
    phone: row.phone,
    hireDate: row.hire_date,
    status: row.status,
    manager: row.staff ? `${row.staff.first_name} ${row.staff.last_name}`.trim() : null,
  };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export async function getDashboardSummary() {
  const { from: monthFrom, to: monthTo } = currentMonthRange();

  const [totalStaff, activeStaff, onLeaveStaff, inactiveStaff, departmentCount, newStaffThisMonth] =
    await Promise.all([
      prisma.staff.count(),
      prisma.staff.count({ where: { status: "ACTIVE" } }),
      prisma.staff.count({ where: { status: "ON_LEAVE" } }),
      prisma.staff.count({ where: { status: "INACTIVE" } }),
      prisma.departments.count(),
      prisma.staff.count({ where: { hire_date: { gte: monthFrom, lt: monthTo } } }),
    ]);

  const [staffByDepartment, staffStatus, attendanceSummary, leaveSummary, recentStaff, recentActivity] =
    await Promise.all([
      getStaffByDepartment(),
      getEmployeeStatusReport(),
      getAttendanceReport({}),
      getLeaveReport({}),
      getRecentStaff(10),
      getRecentActivity(10),
    ]);

  return {
    totalStaff,
    activeStaff,
    onLeave: onLeaveStaff,
    inactiveStaff,
    departments: departmentCount,
    newStaffThisMonth,
    staffByDepartment,
    staffStatus,
    attendanceSummary,
    leaveSummary,
    recentStaff,
    recentActivity,
  };
}

// ---------------------------------------------------------------------------
// Staff report
// ---------------------------------------------------------------------------

export async function getStaffReport(query: StaffReportQuery) {
  assertDateRange(query.hireDateFrom, query.hireDateTo);

  const where = buildStaffWhere(query);
  const orderBy = {
    [STAFF_SORTABLE[query.sortBy]]: query.sortOrder,
  } as Prisma.staffOrderByWithRelationInput;

  const [total, rows] = await Promise.all([
    prisma.staff.count({ where }),
    prisma.staff.findMany({
      where,
      select: staffReportSelect,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    data: rows.map(toStaffReportDto),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

async function fetchAllStaffReport(query: StaffReportQuery) {
  const where = buildStaffWhere(query);
  const orderBy = {
    [STAFF_SORTABLE[query.sortBy]]: query.sortOrder,
  } as Prisma.staffOrderByWithRelationInput;
  const rows = await prisma.staff.findMany({ where, select: staffReportSelect, orderBy });
  return rows.map(toStaffReportDto);
}

// ---------------------------------------------------------------------------
// Department report
// ---------------------------------------------------------------------------

export async function getDepartmentReport() {
  const departments = await prisma.departments.findMany({
    orderBy: { id: "asc" },
    select: {
      id: true,
      department_code: true,
      name: true,
      status: true,
      staff_departments_manager_idTostaff: {
        select: { first_name: true, last_name: true },
      },
    },
  });

  const staff = await prisma.staff.findMany({
    select: { id: true, department_id: true, status: true },
  });

  const [attendanceGroups, leaveGroups] = await Promise.all([
    prisma.attendance.groupBy({ by: ["staff_id", "status"], _count: { _all: true } }),
    prisma.leave_requests.groupBy({ by: ["staff_id", "status"], _count: { _all: true } }),
  ]);

  const staffDeptMap = new Map(staff.map((s) => [s.id.toString(), s.department_id] as [string, bigint]));

  // Build a per-department staff-status count map.
  const statusCounts = new Map<string, Map<string, number>>();
  for (const s of staff) {
    const deptKey = s.department_id.toString();
    const byStatus = statusCounts.get(deptKey) ?? new Map<string, number>();
    byStatus.set(s.status, (byStatus.get(s.status) ?? 0) + 1);
    statusCounts.set(deptKey, byStatus);
  }

  const attendanceByDept = new Map<string, Map<string, number>>();
  for (const g of attendanceGroups) {
    const deptId = staffDeptMap.get(g.staff_id.toString());
    if (deptId == null) continue;
    const key = deptId.toString();
    const byStatus = attendanceByDept.get(key) ?? new Map<string, number>();
    byStatus.set(g.status, (byStatus.get(g.status) ?? 0) + g._count._all);
    attendanceByDept.set(key, byStatus);
  }

  const leaveByDept = new Map<string, Map<string, number>>();
  for (const g of leaveGroups) {
    const deptId = staffDeptMap.get(g.staff_id.toString());
    if (deptId == null) continue;
    const key = deptId.toString();
    const byStatus = leaveByDept.get(key) ?? new Map<string, number>();
    byStatus.set(g.status, (byStatus.get(g.status) ?? 0) + g._count._all);
    leaveByDept.set(key, byStatus);
  }

  return departments.map((d) => {
    const key = d.id.toString();
    const byStatus = statusCounts.get(key) ?? new Map<string, number>();
    const att = attendanceByDept.get(key) ?? new Map<string, number>();
    const lv = leaveByDept.get(key) ?? new Map<string, number>();

    const staffCount = [...byStatus.values()].reduce((a, b) => a + b, 0);

    return {
      id: d.id,
      code: d.department_code,
      name: d.name,
      status: d.status,
      manager: d.staff_departments_manager_idTostaff
        ? `${d.staff_departments_manager_idTostaff.first_name} ${d.staff_departments_manager_idTostaff.last_name}`.trim()
        : null,
      staffCount,
      activeStaff: byStatus.get("ACTIVE") ?? 0,
      inactiveStaff: byStatus.get("INACTIVE") ?? 0,
      onLeave: byStatus.get("ON_LEAVE") ?? 0,
      attendance: {
        present: att.get("PRESENT") ?? 0,
        late: att.get("LATE") ?? 0,
        absent: att.get("ABSENT") ?? 0,
        leave: att.get("LEAVE") ?? 0,
        total: [...att.values()].reduce((a, b) => a + b, 0),
      },
      leave: {
        pending: lv.get("PENDING") ?? 0,
        approved: lv.get("APPROVED") ?? 0,
        rejected: lv.get("REJECTED") ?? 0,
        cancelled: lv.get("CANCELLED") ?? 0,
        total: [...lv.values()].reduce((a, b) => a + b, 0),
      },
    };
  });
}

// ---------------------------------------------------------------------------
// Attendance report & trend
// ---------------------------------------------------------------------------

function buildAttendanceWhere(query: AttendanceReportQuery): Prisma.attendanceWhereInput {
  const conditions: Prisma.attendanceWhereInput[] = [];
  if (query.date) conditions.push({ attendance_date: normalizeDate(query.date) });
  if (query.dateFrom) conditions.push({ attendance_date: { gte: normalizeDate(query.dateFrom) } });
  if (query.dateTo) conditions.push({ attendance_date: { lte: normalizeDate(query.dateTo) } });
  if (query.departmentId !== undefined) {
    conditions.push({ staff: { department_id: BigInt(query.departmentId) } });
  }
  if (query.staffId !== undefined) conditions.push({ staff_id: BigInt(query.staffId) });
  if (query.status) conditions.push({ status: query.status });
  return conditions.length ? { AND: conditions } : {};
}

export async function getAttendanceReport(query: AttendanceReportQuery) {
  assertDateRange(query.dateFrom, query.dateTo);

  const where = buildAttendanceWhere(query);
  const grouped = await prisma.attendance.groupBy({
    by: ["status"],
    _count: { _all: true },
    where,
  });

  const summary = { present: 0, late: 0, absent: 0, leave: 0, total: 0 };
  for (const g of grouped) {
    summary.total += g._count._all;
    if (g.status === "PRESENT") summary.present = g._count._all;
    else if (g.status === "LATE") summary.late = g._count._all;
    else if (g.status === "ABSENT") summary.absent = g._count._all;
    else if (g.status === "LEAVE") summary.leave = g._count._all;
  }

  return summary;
}

export async function getAttendanceTrend(query: AttendanceTrendQuery) {
  assertDateRange(query.dateFrom, query.dateTo);

  const dateFrom = query.dateFrom ? normalizeDate(query.dateFrom) : normalizeDate(new Date(Date.now() - 29 * 86400000));
  const dateTo = query.dateTo ? normalizeDate(query.dateTo) : todayDate();

  const conditions: Prisma.attendanceWhereInput[] = [
    { attendance_date: { gte: dateFrom, lte: dateTo } },
  ];
  if (query.departmentId !== undefined) {
    conditions.push({ staff: { department_id: BigInt(query.departmentId) } });
  }
  const where: Prisma.attendanceWhereInput = { AND: conditions };

  const grouped = await prisma.attendance.groupBy({
    by: ["attendance_date", "status"],
    _count: { _all: true },
    where,
  });

  const byDate = new Map<string, { present: number; late: number; absent: number; leave: number }>();
  for (const g of grouped) {
    const key = formatDate(g.attendance_date);
    const bucket = byDate.get(key) ?? { present: 0, late: 0, absent: 0, leave: 0 };
    if (g.status === "PRESENT") bucket.present = g._count._all;
    else if (g.status === "LATE") bucket.late = g._count._all;
    else if (g.status === "ABSENT") bucket.absent = g._count._all;
    else if (g.status === "LEAVE") bucket.leave = g._count._all;
    byDate.set(key, bucket);
  }

  const result: { date: string; present: number; late: number; absent: number; leave: number }[] = [];
  const cursor = new Date(dateFrom);
  while (cursor <= dateTo) {
    const key = formatDate(cursor);
    result.push({ date: key, ...(byDate.get(key) ?? { present: 0, late: 0, absent: 0, leave: 0 }) });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return result;
}

// ---------------------------------------------------------------------------
// Leave report & by-type
// ---------------------------------------------------------------------------

export async function getLeaveReport(query: LeaveReportQuery) {
  assertDateRange(query.dateFrom, query.dateTo);

  const baseConditions: Prisma.leave_requestsWhereInput[] = [
    ...(query.dateFrom ? [{ start_date: { gte: normalizeDate(query.dateFrom) } }] : []),
    ...(query.dateTo ? [{ start_date: { lte: normalizeDate(query.dateTo) } }] : []),
    ...(query.departmentId !== undefined
      ? [{ staff: { department_id: BigInt(query.departmentId) } }]
      : []),
    ...(query.leaveTypeId !== undefined
      ? [{ leave_type_id: BigInt(query.leaveTypeId) }]
      : []),
    ...(query.staffId !== undefined ? [{ staff_id: BigInt(query.staffId) }] : []),
  ];
  const baseWhere: Prisma.leave_requestsWhereInput = baseConditions.length
    ? { AND: baseConditions }
    : {};

  const statusWhere: Prisma.leave_requestsWhereInput = query.status
    ? { AND: [...baseConditions, { status: query.status }] }
    : baseWhere;

  const today = todayDate();

  const [grouped, approvedDays, onLeaveToday] = await Promise.all([
    prisma.leave_requests.groupBy({ by: ["status"], _count: { _all: true }, where: statusWhere }),
    prisma.leave_requests.aggregate({
      where: { AND: [...baseConditions, { status: "APPROVED" }] },
      _sum: { number_of_days: true },
    }),
    prisma.leave_requests.groupBy({
      by: ["staff_id"],
      where: {
        AND: [...baseConditions, { status: "APPROVED" }, { start_date: { lte: today } }, { end_date: { gte: today } }],
      },
    }),
  ]);

  const counts = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
  let totalRequests = 0;
  for (const g of grouped) {
    totalRequests += g._count._all;
    if (g.status === "PENDING") counts.pending = g._count._all;
    else if (g.status === "APPROVED") counts.approved = g._count._all;
    else if (g.status === "REJECTED") counts.rejected = g._count._all;
    else if (g.status === "CANCELLED") counts.cancelled = g._count._all;
  }

  return {
    totalRequests,
    pending: counts.pending,
    approved: counts.approved,
    rejected: counts.rejected,
    cancelled: counts.cancelled,
    totalApprovedDays: approvedDays._sum.number_of_days?.toNumber() ?? 0,
    onLeaveToday: onLeaveToday.length,
  };
}

export async function getLeaveByType(query: LeaveByTypeQuery) {
  assertDateRange(query.dateFrom, query.dateTo);

  const baseConditions: Prisma.leave_requestsWhereInput[] = [
    ...(query.dateFrom ? [{ start_date: { gte: normalizeDate(query.dateFrom) } }] : []),
    ...(query.dateTo ? [{ start_date: { lte: normalizeDate(query.dateTo) } }] : []),
    ...(query.departmentId !== undefined
      ? [{ staff: { department_id: BigInt(query.departmentId) } }]
      : []),
  ];
  const baseWhere: Prisma.leave_requestsWhereInput = baseConditions.length
    ? { AND: baseConditions }
    : {};

  const [types, requestCounts, approvedDays] = await Promise.all([
    prisma.leave_types.findMany({ select: { id: true, name: true }, orderBy: { id: "asc" } }),
    prisma.leave_requests.groupBy({
      by: ["leave_type_id"],
      _count: { _all: true },
      where: baseWhere,
    }),
    prisma.leave_requests.groupBy({
      by: ["leave_type_id"],
      _sum: { number_of_days: true },
      where: { AND: [...baseConditions, { status: "APPROVED" }] },
    }),
  ]);

  const requestMap = new Map(requestCounts.map((r) => [r.leave_type_id.toString(), r._count._all]));
  const daysMap = new Map(
    approvedDays.map((r) => [r.leave_type_id.toString(), r._sum.number_of_days?.toNumber() ?? 0]),
  );

  return types.map((t) => ({
    leaveTypeId: t.id,
    leaveType: t.name,
    requests: requestMap.get(t.id.toString()) ?? 0,
    approvedDays: daysMap.get(t.id.toString()) ?? 0,
  }));
}

// ---------------------------------------------------------------------------
// Employee status, staff-by-department, recent staff, recent activity
// ---------------------------------------------------------------------------

export async function getEmployeeStatusReport() {
  const grouped = await prisma.staff.groupBy({ by: ["status"], _count: { _all: true } });

  const status = { active: 0, inactive: 0, onLeave: 0 };
  let total = 0;
  for (const g of grouped) {
    total += g._count._all;
    if (g.status === "ACTIVE") status.active = g._count._all;
    else if (g.status === "INACTIVE") status.inactive = g._count._all;
    else if (g.status === "ON_LEAVE") status.onLeave = g._count._all;
  }

  return { ...status, total };
}

export async function getStaffByDepartment() {
  const [departments, counts] = await Promise.all([
    prisma.departments.findMany({ select: { id: true, name: true }, orderBy: { id: "asc" } }),
    prisma.staff.groupBy({ by: ["department_id"], _count: { _all: true } }),
  ]);

  const countMap = new Map(counts.map((c) => [c.department_id.toString(), c._count._all]));

  return departments.map((d) => ({
    departmentId: d.id,
    department: d.name,
    count: countMap.get(d.id.toString()) ?? 0,
  }));
}

export async function getRecentStaff(limit: number) {
  const rows = await prisma.staff.findMany({
    orderBy: [{ hire_date: "desc" }, { created_at: "desc" }],
    take: limit,
    select: {
      employee_id: true,
      first_name: true,
      last_name: true,
      hire_date: true,
      departments_staff_department_idTodepartments: { select: { name: true } },
      positions: { select: { title: true } },
    },
  });

  return rows.map((r) => ({
    employeeId: r.employee_id,
    name: `${r.first_name} ${r.last_name}`.trim(),
    department: r.departments_staff_department_idTodepartments.name,
    position: r.positions.title,
    hireDate: r.hire_date,
  }));
}

export async function getRecentActivity(limit: number) {
  const rows = await prisma.audit_logs.findMany({
    orderBy: { id: "desc" },
    take: limit,
    select: {
      action: true,
      module: true,
      target_type: true,
      target_id: true,
      result: true,
      created_at: true,
      users: { select: { username: true } },
    },
  });

  return rows.map((r) => ({
    timestamp: r.created_at,
    user: r.users?.username ?? null,
    action: r.action,
    module: r.module,
    target: r.target_type ? (r.target_id ? `${r.target_type}:${r.target_id}` : r.target_type) : null,
    result: r.result,
  }));
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

const EXPORT_FORMATS = ["csv"] as const;
const REPORT_TYPES: ReportType[] = ["staff", "department", "attendance", "leave", "employee-status"];

interface CsvSpec {
  headers: string[];
  rows: unknown[][];
}

function csvEscape(value: unknown): string {
  if (value == null) return "";
  let s: string;
  if (value instanceof Date) s = formatDate(value);
  else if (typeof value === "bigint") s = value.toString();
  else s = String(value);

  // Neutralize spreadsheet formula injection: cells beginning with =, +, -, @,
  // tab or CR could be interpreted as formulas/DDE commands by Excel/Sheets.
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }

  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildCsv(spec: CsvSpec): string {
  const lines = [spec.headers.map(csvEscape).join(",")];
  for (const row of spec.rows) {
    lines.push(row.map(csvEscape).join(","));
  }
  // BOM prefix so Excel detects UTF-8 (preserves non-ASCII characters).
  return `﻿${lines.join("\r\n")}`;
}

async function buildExportData(reportType: ReportType, filters: Record<string, unknown>): Promise<CsvSpec> {
  switch (reportType) {
    case "staff": {
      const query = staffReportQuerySchema.parse(filters);
      const rows = await fetchAllStaffReport(query);
      return {
        headers: ["Employee ID", "Name", "Department", "Position", "Email", "Phone", "Hire Date", "Status", "Manager"],
        rows: rows.map((r) => [
          r.employeeId,
          r.name,
          r.department,
          r.position,
          r.email,
          r.phone,
          r.hireDate,
          r.status,
          r.manager,
        ]),
      };
    }
    case "department": {
      const rows = await getDepartmentReport();
      return {
        headers: ["Code", "Name", "Manager", "Staff Count", "Active Staff", "Inactive Staff", "On Leave"],
        rows: rows.map((r) => [
          r.code,
          r.name,
          r.manager,
          r.staffCount,
          r.activeStaff,
          r.inactiveStaff,
          r.onLeave,
        ]),
      };
    }
    case "attendance": {
      const query = attendanceReportQuerySchema.parse(filters ?? {});
      const summary = await getAttendanceReport(query);
      return {
        headers: ["Present", "Late", "Absent", "Leave", "Total"],
        rows: [[summary.present, summary.late, summary.absent, summary.leave, summary.total]],
      };
    }
    case "leave": {
      const query = leaveReportQuerySchema.parse(filters ?? {});
      const summary = await getLeaveReport(query);
      return {
        headers: ["Total Requests", "Pending", "Approved", "Rejected", "Cancelled", "Total Approved Days", "On Leave Today"],
        rows: [
          [
            summary.totalRequests,
            summary.pending,
            summary.approved,
            summary.rejected,
            summary.cancelled,
            summary.totalApprovedDays,
            summary.onLeaveToday,
          ],
        ],
      };
    }
    case "employee-status": {
      const status = await getEmployeeStatusReport();
      return {
        headers: ["Status", "Count"],
        rows: [
          ["Active", status.active],
          ["Inactive", status.inactive],
          ["On Leave", status.onLeave],
        ],
      };
    }
  }
}

export interface ExportResult {
  content: string;
  filename: string;
  contentType: string;
}

export async function exportReport(
  reportType: string,
  format: string,
  filters: Record<string, unknown> | undefined,
  user: AuthUser,
  request: NextRequest,
): Promise<ExportResult> {
  if (!REPORT_TYPES.includes(reportType as ReportType)) {
    throw new AppError(422, "INVALID_REPORT_TYPE", `Unsupported report type: ${reportType}`);
  }
  if (!EXPORT_FORMATS.includes(format as (typeof EXPORT_FORMATS)[number])) {
    throw new AppError(422, "INVALID_EXPORT_FORMAT", `Unsupported export format: ${format}`);
  }

  const auditBase = {
    userId: user.id,
    action: "EXPORT",
    module: "REPORT",
    targetType: "report",
    targetId: reportType,
    request,
  };

  try {
    const safeFilters = filters ?? {};
    const spec = await buildExportData(reportType as ReportType, safeFilters);
    const content = buildCsv(spec);
    const filename = `${reportType}-report-${localDateString()}.csv`;

    await writeAuditLog({
      ...auditBase,
      result: "SUCCESS",
      metadata: { reportType, format, filters: safeFilters },
    });

    return { content, filename, contentType: "text/csv; charset=utf-8" };
  } catch (error) {
    await writeAuditLog({
      ...auditBase,
      result: "FAILURE",
      metadata: { reportType, format },
    });
    throw error;
  }
}
