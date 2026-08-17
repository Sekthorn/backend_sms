import { z } from "zod";

// ---- Leave types ----
export const createLeaveTypeSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  description: z.string().trim().max(1000).nullable().optional(),
  defaultDays: z.coerce.number().min(0).max(999).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export const updateLeaveTypeSchema = createLeaveTypeSchema.partial();

export const leaveTypeListQuerySchema = z.object({
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

// ---- Leave requests ----
export const createLeaveSchema = z.object({
  staffId: z.coerce.number().int().positive("Staff is required"),
  leaveTypeId: z.coerce.number().int().positive("Leave type is required"),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  numberOfDays: z.coerce.number().positive().optional(),
  reason: z.string().trim().max(2000).nullable().optional(),
});

export const updateLeaveSchema = z.object({
  leaveTypeId: z.coerce.number().int().positive().optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  numberOfDays: z.coerce.number().positive().optional(),
  reason: z.string().trim().max(2000).nullable().optional(),
});

export const rejectLeaveSchema = z.object({
  reason: z.string().trim().min(1, "Rejection reason is required").max(1000),
});

export const leaveListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  staffId: z.coerce.number().int().positive().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  leaveTypeId: z.coerce.number().int().positive().optional(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  sortBy: z
    .enum(["createdAt", "startDate", "endDate", "status", "numberOfDays"])
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const leaveSummaryQuerySchema = z.object({
  date: z.coerce.date().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  leaveTypeId: z.coerce.number().int().positive().optional(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
});

export type CreateLeaveTypeInput = z.infer<typeof createLeaveTypeSchema>;
export type UpdateLeaveTypeInput = z.infer<typeof updateLeaveTypeSchema>;
export type CreateLeaveInput = z.infer<typeof createLeaveSchema>;
export type UpdateLeaveInput = z.infer<typeof updateLeaveSchema>;
export type LeaveListQuery = z.infer<typeof leaveListQuerySchema>;
export type LeaveSummaryQuery = z.infer<typeof leaveSummaryQuerySchema>;
