import bcrypt from "bcryptjs";
import type { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { AppError, errors } from "@/lib/errors";
import { assertPasswordPolicy, getPasswordMinLength } from "@/services/settings.service";
import type { AuthUser } from "@/types/auth";
import type { CreateUserInput, UpdateUserInput, UserListQuery } from "@/validators/user.schema";

const userInclude = {
  roles: { select: { id: true, name: true } },
  staff: { select: { id: true, employee_id: true, first_name: true, last_name: true } },
} as const;

interface UserRow {
  id: bigint;
  username: string;
  email: string;
  status: string;
  role_id: bigint;
  staff_id: bigint | null;
  last_login_at: Date | null;
  password_changed_at: Date | null;
  created_at: Date;
  updated_at: Date;
  roles: { id: bigint; name: string };
  staff: { id: bigint; employee_id: string; first_name: string; last_name: string } | null;
}

export interface UserDto {
  id: bigint;
  username: string;
  email: string;
  status: string;
  roleId: bigint;
  staffId: bigint | null;
  lastLoginAt: Date | null;
  passwordChangedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  role: { id: bigint; name: string };
  staff: { id: bigint; employeeId: string; firstName: string; lastName: string } | null;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function toDto(row: UserRow): UserDto {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    status: row.status,
    roleId: row.role_id,
    staffId: row.staff_id,
    lastLoginAt: row.last_login_at,
    passwordChangedAt: row.password_changed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    role: { id: row.roles.id, name: row.roles.name },
    staff: row.staff
      ? {
          id: row.staff.id,
          employeeId: row.staff.employee_id,
          firstName: row.staff.first_name,
          lastName: row.staff.last_name,
        }
      : null,
  };
}

function buildUserSearchCondition(search: string): Prisma.usersWhereInput {
  const term = search.trim();
  const tokens = term.split(/\s+/).filter(Boolean);
  return {
    OR: [
      { username: { contains: term } },
      { email: { contains: term } },
      { staff: { employee_id: { contains: term } } },
      {
        AND: tokens.map((token) => ({
          staff: { OR: [{ first_name: { contains: token } }, { last_name: { contains: token } }] },
        })),
      },
    ],
  };
}

const SORTABLE: Record<string, string> = {
  username: "username",
  email: "email",
  createdAt: "created_at",
  lastLogin: "last_login_at",
  status: "status",
};

export async function listUsers(
  query: UserListQuery,
): Promise<{ data: UserDto[]; pagination: Pagination }> {
  const conditions: Prisma.usersWhereInput[] = [];

  if (query.search) conditions.push(buildUserSearchCondition(query.search));
  if (query.roleId !== undefined) conditions.push({ role_id: BigInt(query.roleId) });
  if (query.status) conditions.push({ status: query.status });
  if (query.staffId !== undefined) conditions.push({ staff_id: BigInt(query.staffId) });

  const where: Prisma.usersWhereInput = conditions.length ? { AND: conditions } : {};
  const orderBy = { [SORTABLE[query.sortBy]]: query.sortOrder } as Prisma.usersOrderByWithRelationInput;

  const [total, rows] = await Promise.all([
    prisma.users.count({ where }),
    prisma.users.findMany({
      where,
      include: userInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    data: rows.map(toDto),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getUser(id: bigint): Promise<UserDto> {
  const row = await prisma.users.findUnique({ where: { id }, include: userInclude });
  if (!row) throw errors.notFound("User not found");
  return toDto(row);
}

export async function getUserPermissions(id: bigint) {
  const user = await prisma.users.findUnique({
    where: { id },
    include: { roles: { include: { role_permissions: { include: { permissions: true } } } } },
  });
  if (!user) throw errors.notFound("User not found");

  const permissions = user.roles.role_permissions.map((rp) => ({
    id: rp.permissions.id,
    name: rp.permissions.name,
    module: rp.permissions.module,
  }));

  return {
    user: { id: user.id, username: user.username, roleId: user.role_id, roleName: user.roles.name },
    permissions,
  };
}

async function assertRoleAndStaff(roleId: number, staffId: number | null): Promise<void> {
  const role = await prisma.roles.findUnique({ where: { id: BigInt(roleId) } });
  if (!role) throw new AppError(404, "ROLE_NOT_FOUND", "Role not found");

  if (staffId != null) {
    const staff = await prisma.staff.findUnique({ where: { id: BigInt(staffId) } });
    if (!staff) throw new AppError(404, "STAFF_NOT_FOUND", "Staff not found");
    if (staff.status === "INACTIVE") {
      throw new AppError(422, "STAFF_INACTIVE", "Staff is inactive and cannot be linked to an account");
    }
  }
}

export async function createUser(
  input: CreateUserInput,
  actor: AuthUser,
  request: NextRequest,
): Promise<UserDto> {
  if (await prisma.users.findUnique({ where: { username: input.username } })) {
    throw new AppError(409, "DUPLICATE_USERNAME", "Username already exists");
  }
  if (await prisma.users.findUnique({ where: { email: input.email } })) {
    throw new AppError(409, "DUPLICATE_EMAIL", "Email already exists");
  }

  await assertRoleAndStaff(input.roleId, input.staffId ?? null);

  await assertPasswordPolicy(input.password, await getPasswordMinLength());

  const passwordHash = await bcrypt.hash(input.password, 12);

  const created = await prisma.users.create({
    data: {
      username: input.username,
      email: input.email,
      password_hash: passwordHash,
      role_id: BigInt(input.roleId),
      staff_id: input.staffId != null ? BigInt(input.staffId) : null,
      status: input.status ?? "ACTIVE",
      password_changed_at: new Date(),
    },
    include: userInclude,
  });

  await writeAuditLog({
    userId: actor.id,
    action: "CREATE",
    module: "USER",
    targetType: "user",
    targetId: created.id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(created);
}

export async function updateUser(
  id: bigint,
  input: UpdateUserInput,
  actor: AuthUser,
  request: NextRequest,
): Promise<UserDto> {
  const existing = await prisma.users.findUnique({
    where: { id },
    include: { roles: { select: { name: true } } },
  });
  if (!existing) throw errors.notFound("User not found");

  // Prevent an administrator from changing their own role or status.
  if (id === actor.id && (input.roleId !== undefined || input.status !== undefined)) {
    throw new AppError(
      409,
      "CANNOT_CHANGE_SELF_ROLE_OR_STATUS",
      "You cannot change your own role or status",
    );
  }

  // Prevent disabling or demoting the last active Super Admin.
  const demotesSuperAdmin =
    existing.roles.name === "Super Admin" &&
    (input.status === "DISABLED" ||
      (input.roleId !== undefined && BigInt(input.roleId) !== existing.role_id));
  if (demotesSuperAdmin) {
    const otherActiveSuperAdmins = await prisma.users.count({
      where: { roles: { name: "Super Admin" }, status: "ACTIVE", id: { not: id } },
    });
    if (otherActiveSuperAdmins === 0) {
      throw new AppError(
        409,
        "CANNOT_DISABLE_LAST_SUPER_ADMIN",
        "Cannot disable or demote the last active Super Admin",
      );
    }
  }

  if (input.username && input.username !== existing.username) {
    if (await prisma.users.findUnique({ where: { username: input.username } })) {
      throw new AppError(409, "DUPLICATE_USERNAME", "Username already exists");
    }
  }
  if (input.email && input.email !== existing.email) {
    if (await prisma.users.findUnique({ where: { email: input.email } })) {
      throw new AppError(409, "DUPLICATE_EMAIL", "Email already exists");
    }
  }
  if (input.roleId !== undefined || input.staffId !== undefined) {
    await assertRoleAndStaff(
      input.roleId ?? Number(existing.role_id),
      input.staffId !== undefined
        ? input.staffId
        : existing.staff_id != null
          ? Number(existing.staff_id)
          : null,
    );
  }

  const updated = await prisma.users.update({
    where: { id },
    data: {
      ...(input.username !== undefined ? { username: input.username } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.roleId !== undefined ? { role_id: BigInt(input.roleId) } : {}),
      ...(input.staffId !== undefined
        ? { staff_id: input.staffId != null ? BigInt(input.staffId) : null }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
    include: userInclude,
  });

  await writeAuditLog({
    userId: actor.id,
    action: "UPDATE",
    module: "USER",
    targetType: "user",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}

export async function disableUser(
  id: bigint,
  actor: AuthUser,
  request: NextRequest,
): Promise<UserDto> {
  if (id === actor.id) {
    throw new AppError(409, "CANNOT_DISABLE_SELF", "You cannot disable your own account");
  }

  const existing = await prisma.users.findUnique({
    where: { id },
    include: { roles: { select: { name: true } } },
  });
  if (!existing) throw errors.notFound("User not found");
  if (existing.status === "DISABLED") {
    throw new AppError(409, "USER_ALREADY_DISABLED", "User is already disabled");
  }

  if (existing.roles.name === "Super Admin") {
    const otherActiveSuperAdmins = await prisma.users.count({
      where: { roles: { name: "Super Admin" }, status: "ACTIVE", id: { not: id } },
    });
    if (otherActiveSuperAdmins === 0) {
      throw new AppError(
        409,
        "CANNOT_DISABLE_LAST_SUPER_ADMIN",
        "Cannot disable the last active Super Admin",
      );
    }
  }

  const updated = await prisma.users.update({
    where: { id },
    data: { status: "DISABLED" },
    include: userInclude,
  });

  await writeAuditLog({
    userId: actor.id,
    action: "DISABLE",
    module: "USER",
    targetType: "user",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}

export async function enableUser(
  id: bigint,
  actor: AuthUser,
  request: NextRequest,
): Promise<UserDto> {
  const existing = await prisma.users.findUnique({ where: { id }, include: userInclude });
  if (!existing) throw errors.notFound("User not found");
  if (existing.status === "ACTIVE") {
    throw new AppError(409, "USER_ALREADY_ENABLED", "User is already active");
  }

  const updated = await prisma.users.update({
    where: { id },
    data: { status: "ACTIVE" },
    include: userInclude,
  });

  await writeAuditLog({
    userId: actor.id,
    action: "ENABLE",
    module: "USER",
    targetType: "user",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}

export async function resetUserPassword(
  id: bigint,
  password: string,
  actor: AuthUser,
  request: NextRequest,
): Promise<UserDto> {
  const existing = await prisma.users.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("User not found");

  await assertPasswordPolicy(password, await getPasswordMinLength());

  const passwordHash = await bcrypt.hash(password, 12);

  const updated = await prisma.users.update({
    where: { id },
    data: { password_hash: passwordHash, password_changed_at: new Date() },
    include: userInclude,
  });

  await writeAuditLog({
    userId: actor.id,
    action: "RESET_PASSWORD",
    module: "USER",
    targetType: "user",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toDto(updated);
}
