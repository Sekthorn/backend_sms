import { z } from "zod";

export const createUserSchema = z.object({
  username: z.string().trim().min(1, "Username is required").max(50),
  email: z.string().trim().email("Invalid email address").max(150),
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
  staffId: z.coerce.number().int().positive().nullable().optional(),
  roleId: z.coerce.number().int().positive("Role is required"),
  status: z.enum(["ACTIVE", "DISABLED", "LOCKED"]).optional(),
});

export const updateUserSchema = z.object({
  username: z.string().trim().min(1).max(50).optional(),
  email: z.string().trim().email("Invalid email address").max(150).optional(),
  staffId: z.coerce.number().int().positive().nullable().optional(),
  roleId: z.coerce.number().int().positive().optional(),
  status: z.enum(["ACTIVE", "DISABLED", "LOCKED"]).optional(),
});

export const resetPasswordSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
});

export const userListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  roleId: z.coerce.number().int().positive().optional(),
  status: z.enum(["ACTIVE", "DISABLED", "LOCKED"]).optional(),
  staffId: z.coerce.number().int().positive().optional(),
  sortBy: z.enum(["username", "email", "createdAt", "lastLogin", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type UserListQuery = z.infer<typeof userListQuerySchema>;
