import type { AuthUser } from "@/types/auth";
import { AppError } from "./errors";

export function hasPermission(user: AuthUser, permission: string): boolean {
  return user.permissions.includes(permission);
}

export function requirePermission(user: AuthUser, permission: string): void {
  if (!hasPermission(user, permission)) {
    throw new AppError(403, "FORBIDDEN", `Missing required permission: ${permission}`);
  }
}
