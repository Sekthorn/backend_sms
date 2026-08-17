import { z } from "zod";

export const createDepartmentSchema = z.object({
  code: z.string().trim().min(1, "Department code is required").max(20),
  name: z.string().trim().min(1, "Department name is required").max(100),
  description: z.string().trim().max(1000).nullable().optional(),
  managerId: z.coerce.number().int().positive().nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export const updateDepartmentSchema = createDepartmentSchema.partial();

export const departmentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  managerId: z.coerce.number().int().positive().optional(),
  sortBy: z.enum(["name", "code", "createdAt", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
export type DepartmentListQuery = z.infer<typeof departmentListQuerySchema>;
