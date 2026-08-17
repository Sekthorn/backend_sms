import bcrypt from "bcryptjs";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { signAuthToken } from "@/lib/auth";
import { errors } from "@/lib/errors";
import { writeAuditLog } from "@/lib/audit";
import type { AuthUser, SafeUser } from "@/types/auth";
import type { LoginInput } from "@/validators/auth.schema";

export function toSafeUser(user: AuthUser): SafeUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    status: user.status,
    role: { id: user.roleId, name: user.roleName },
    staff: user.staff
      ? {
          id: user.staff.id,
          employeeId: user.staff.employeeId,
          firstName: user.staff.firstName,
          lastName: user.staff.lastName,
        }
      : null,
    permissions: user.permissions,
  };
}

export async function login(
  input: LoginInput,
  request: NextRequest,
): Promise<{ token: string; user: SafeUser }> {
  const user = await prisma.users.findFirst({
    where: { OR: [{ username: input.identifier }, { email: input.identifier }] },
    include: {
      roles: { include: { role_permissions: { include: { permissions: true } } } },
      staff: { select: { id: true, employee_id: true, first_name: true, last_name: true } },
    },
  });

  if (!user) {
    await writeAuditLog({
      action: "LOGIN",
      module: "AUTH",
      result: "FAILURE",
      metadata: { identifier: input.identifier },
      request,
    });
    throw errors.invalidCredentials();
  }

  if (user.status === "DISABLED") {
    await writeAuditLog({
      userId: user.id,
      action: "LOGIN",
      module: "AUTH",
      result: "FAILURE",
      metadata: { identifier: input.identifier, reason: "disabled" },
      request,
    });
    throw errors.accountDisabled();
  }
  if (user.status === "LOCKED") {
    await writeAuditLog({
      userId: user.id,
      action: "LOGIN",
      module: "AUTH",
      result: "FAILURE",
      metadata: { identifier: input.identifier, reason: "locked" },
      request,
    });
    throw errors.accountLocked();
  }

  const passwordValid = await bcrypt.compare(input.password, user.password_hash);
  if (!passwordValid) {
    await writeAuditLog({
      userId: user.id,
      action: "LOGIN",
      module: "AUTH",
      result: "FAILURE",
      metadata: { identifier: input.identifier },
      request,
    });
    throw errors.invalidCredentials();
  }

  await prisma.users.update({
    where: { id: user.id },
    data: { last_login_at: new Date() },
  });

  const token = signAuthToken(user.id, user.role_id);

  await writeAuditLog({
    userId: user.id,
    action: "LOGIN",
    module: "AUTH",
    result: "SUCCESS",
    metadata: { identifier: input.identifier },
    request,
  });

  const authUser: AuthUser = {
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

  return { token, user: toSafeUser(authUser) };
}

export async function logout(user: AuthUser | null, request: NextRequest): Promise<void> {
  await writeAuditLog({
    userId: user?.id ?? null,
    action: "LOGOUT",
    module: "AUTH",
    result: "SUCCESS",
    request,
  });
}
