import { z } from "zod";

const staffStatusEnum = z.enum(["ACTIVE", "ON_LEAVE", "INACTIVE"]);
const leaveStatusEnum = z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]);
const attendanceStatusEnum = z.enum(["PRESENT", "LATE", "ABSENT", "LEAVE"]);

const pageSchema = z.coerce.number().int().min(1).default(1);
const limitSchema = z.coerce.number().int().min(1).max(100).default(20);

export const staffReportQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  positionId: z.coerce.number().int().positive().optional(),
  status: staffStatusEnum.optional(),
  hireDateFrom: z.coerce.date().optional(),
  hireDateTo: z.coerce.date().optional(),
  sortBy: z
    .enum(["employeeId", "firstName", "lastName", "hireDate", "createdAt", "status"])
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const attendanceReportQuerySchema = z.object({
  date: z.coerce.date().optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  staffId: z.coerce.number().int().positive().optional(),
  status: attendanceStatusEnum.optional(),
});

export const attendanceTrendQuerySchema = z.object({
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
});

export const leaveReportQuerySchema = z.object({
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  leaveTypeId: z.coerce.number().int().positive().optional(),
  staffId: z.coerce.number().int().positive().optional(),
  status: leaveStatusEnum.optional(),
});

export const leaveByTypeQuerySchema = z.object({
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
});

export const recentStaffQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const recentActivityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const reportTypeEnum = z.enum(["staff", "department", "attendance", "leave", "employee-status"]);

// reportType/format are validated explicitly in the service so that invalid
// values surface the dedicated INVALID_REPORT_TYPE / INVALID_EXPORT_FORMAT codes.
export const exportReportSchema = z.object({
  reportType: z.string().trim().min(1),
  format: z.string().trim().min(1).default("csv"),
  filters: z.record(z.string(), z.unknown()).optional(),
});

export type StaffReportQuery = z.infer<typeof staffReportQuerySchema>;
export type AttendanceReportQuery = z.infer<typeof attendanceReportQuerySchema>;
export type AttendanceTrendQuery = z.infer<typeof attendanceTrendQuerySchema>;
export type LeaveReportQuery = z.infer<typeof leaveReportQuerySchema>;
export type LeaveByTypeQuery = z.infer<typeof leaveByTypeQuerySchema>;
export type RecentStaffQuery = z.infer<typeof recentStaffQuerySchema>;
export type RecentActivityQuery = z.infer<typeof recentActivityQuerySchema>;
export type ExportReportInput = z.infer<typeof exportReportSchema>;
export type ReportType = z.infer<typeof reportTypeEnum>;
