import { z } from "zod";

export const createRoleSchema = z.object({
  name: z.string().trim().min(1, "Role name is required").max(50),
  description: z.string().trim().max(255).nullable().optional(),
});

export const updateRoleSchema = createRoleSchema.partial();

export const assignPermissionSchema = z.object({
  permissionId: z.coerce.number().int().positive("Permission is required"),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
export type AssignPermissionInput = z.infer<typeof assignPermissionSchema>;
