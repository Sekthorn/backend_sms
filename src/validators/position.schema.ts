import { z } from "zod";

export const createPositionSchema = z.object({
  title: z.string().trim().min(1, "Position title is required").max(100),
  description: z.string().trim().max(1000).nullable().optional(),
  departmentId: z.coerce.number().int().positive("Department is required"),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export const updatePositionSchema = createPositionSchema.partial();

export const positionListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  sortBy: z.enum(["title", "createdAt", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreatePositionInput = z.infer<typeof createPositionSchema>;
export type UpdatePositionInput = z.infer<typeof updatePositionSchema>;
export type PositionListQuery = z.infer<typeof positionListQuerySchema>;
