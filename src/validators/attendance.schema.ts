import { z } from "zod";

export const createAttendanceSchema = z.object({
  staffId: z.coerce.number().int().positive("Staff is required"),
  attendanceDate: z.coerce.date(),
  checkIn: z.coerce.date().nullable().optional(),
  checkOut: z.coerce.date().nullable().optional(),
  status: z.enum(["PRESENT", "LATE", "ABSENT", "LEAVE"]).optional(),
  remarks: z.string().trim().max(1000).nullable().optional(),
});

export const updateAttendanceSchema = createAttendanceSchema.omit({ staffId: true }).partial();

export const checkInSchema = z.object({
  staffId: z.coerce.number().int().positive("Staff is required"),
  date: z.coerce.date().optional(),
});

export const checkOutSchema = z.object({
  staffId: z.coerce.number().int().positive("Staff is required"),
  date: z.coerce.date().optional(),
});

export const attendanceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  staffId: z.coerce.number().int().positive().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  status: z.enum(["PRESENT", "LATE", "ABSENT", "LEAVE"]).optional(),
  date: z.coerce.date().optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  sortBy: z
    .enum([
      "attendanceDate",
      "checkIn",
      "checkOut",
      "status",
      "createdAt",
      "employeeId",
      "firstName",
      "lastName",
    ])
    .default("attendanceDate"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const attendanceSummaryQuerySchema = z.object({
  date: z.coerce.date().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
});

export const staffAttendanceQuerySchema = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  status: z.enum(["PRESENT", "LATE", "ABSENT", "LEAVE"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z
    .enum([
      "attendanceDate",
      "checkIn",
      "checkOut",
      "status",
      "createdAt",
      "employeeId",
      "firstName",
      "lastName",
    ])
    .default("attendanceDate"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateAttendanceInput = z.infer<typeof createAttendanceSchema>;
export type UpdateAttendanceInput = z.infer<typeof updateAttendanceSchema>;
export type CheckInInput = z.infer<typeof checkInSchema>;
export type CheckOutInput = z.infer<typeof checkOutSchema>;
export type AttendanceListQuery = z.infer<typeof attendanceListQuerySchema>;
export type AttendanceSummaryQuery = z.infer<typeof attendanceSummaryQuerySchema>;
export type StaffAttendanceQuery = z.infer<typeof staffAttendanceQuerySchema>;
