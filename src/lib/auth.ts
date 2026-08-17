import jwt from "jsonwebtoken";
import type { NextRequest } from "next/server";
import { prisma } from "./prisma";
import { AppError } from "./errors";
import type { AuthUser } from "@/types/auth";

export const AUTH_COOKIE = "auth_token";

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not set. Check your .env file.");
  }
  return secret;
}

export function getJwtExpiresIn(): string {
  return process.env.JWT_EXPIRES_IN || "8h";
}

export function expiresInSeconds(expiresIn: string): number {
  const match = /^(\d+)([smhd])$/.exec(expiresIn);
  if (!match) return 28800;
  const value = Number(match[1]);
  const unit = match[2] as "s" | "m" | "h" | "d";
  const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[unit] ?? 3600;
  return value * multiplier;
}

export function signAuthToken(userId: bigint, roleId: bigint): string {
  return jwt.sign({ sub: userId.toString(), roleId: roleId.toString() }, getJwtSecret(), {
    expiresIn: getJwtExpiresIn() as jwt.SignOptions["expiresIn"],
  });
}

export function verifyAuthToken(token: string): { userId: bigint; roleId: bigint } | null {
  try {
    const payload = jwt.verify(token, getJwtSecret());
    if (typeof payload === "string" || typeof payload !== "object" || !payload.sub) {
      return null;
    }
    return {
      userId: BigInt(String(payload.sub)),
      roleId: BigInt(String((payload as jwt.JwtPayload).roleId ?? "")),
    };
  } catch {
    return null;
  }
}

export async function getCurrentUser(request: NextRequest): Promise<AuthUser | null> {
  const token = request.cookies.get(AUTH_COOKIE)?.value;
  if (!token) return null;

  const payload = verifyAuthToken(token);
  if (!payload) return null;

  const user = await prisma.users.findUnique({
    where: { id: payload.userId },
    include: {
      roles: { include: { role_permissions: { include: { permissions: true } } } },
      staff: { select: { id: true, employee_id: true, first_name: true, last_name: true } },
    },
  });

  if (!user || user.status === "DISABLED" || user.status === "LOCKED") {
    return null;
  }

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    status: user.status,
    roleId: user.role_id,
    roleName: user.roles.name,
    staffId: user.staff_id,
    staff: user.staff
      ? {
          id: user.staff.id,
          employeeId: user.staff.employee_id,
          firstName: user.staff.first_name,
          lastName: user.staff.last_name,
        }
      : null,
    permissions: user.roles.role_permissions.map((rp) => rp.permissions.name),
  };
}

export async function requireAuth(request: NextRequest): Promise<AuthUser> {
  const user = await getCurrentUser(request);
  if (!user) {
    throw new AppError(401, "AUTH_REQUIRED", "Authentication required");
  }
  return user;
}
