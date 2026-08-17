import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { AppError, errors } from "@/lib/errors";
import type { AuthUser } from "@/types/auth";
import type {
  AssignPermissionInput,
  CreateRoleInput,
  UpdateRoleInput,
} from "@/validators/role.schema";

const PROTECTED_ROLES = ["Super Admin", "HR Admin", "Manager", "Staff"];

interface RoleWithCounts {
  id: bigint;
  name: string;
  description: string | null;
  created_at: Date;
  updated_at: Date;
  _count: { users: number; role_permissions: number };
}

interface PermissionDto {
  id: bigint;
  name: string;
  module: string;
  description: string | null;
}

export interface RoleDto {
  id: bigint;
  name: string;
  description: string | null;
  userCount: number;
  permissionCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface RoleDetailDto extends RoleDto {
  permissions: PermissionDto[];
}

function toPermissionDto(p: {
  id: bigint;
  name: string;
  module: string;
  description: string | null;
}): PermissionDto {
  return { id: p.id, name: p.name, module: p.module, description: p.description };
}

function toRoleDto(row: RoleWithCounts): RoleDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    userCount: row._count.users,
    permissionCount: row._count.role_permissions,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getRoles(): Promise<RoleDto[]> {
  const rows = await prisma.roles.findMany({
    include: { _count: { select: { users: true, role_permissions: true } } },
    orderBy: { id: "asc" },
  });
  return rows.map(toRoleDto);
}

async function fetchRole(id: bigint) {
  const role = await prisma.roles.findUnique({
    where: { id },
    include: {
      _count: { select: { users: true, role_permissions: true } },
      role_permissions: { include: { permissions: true }, orderBy: { permission_id: "asc" } },
    },
  });
  if (!role) throw errors.notFound("Role not found");
  return role;
}

export async function getRoleById(id: bigint): Promise<RoleDetailDto> {
  const role = await fetchRole(id);
  return {
    ...toRoleDto(role),
    permissions: role.role_permissions.map((rp) => toPermissionDto(rp.permissions)),
  };
}

export async function getRolePermissions(id: bigint) {
  const role = await fetchRole(id);
  const permissions = role.role_permissions.map((rp) => toPermissionDto(rp.permissions));
  const byModule: Record<string, string[]> = {};
  for (const p of permissions) {
    (byModule[p.module] ??= []).push(p.name);
  }
  return { role: { id: role.id, name: role.name }, permissions, byModule };
}

export async function listPermissions() {
  const permissions = await prisma.permissions.findMany({
    orderBy: [{ module: "asc" }, { id: "asc" }],
  });
  const byModule: Record<string, string[]> = {};
  for (const p of permissions) {
    (byModule[p.module] ??= []).push(p.name);
  }
  return { byModule, permissions: permissions.map(toPermissionDto) };
}

export async function createRole(
  input: CreateRoleInput,
  user: AuthUser,
  request: NextRequest,
): Promise<RoleDto> {
  if (await prisma.roles.findUnique({ where: { name: input.name } })) {
    throw errors.conflict("Role name already exists");
  }

  const created = await prisma.roles.create({
    data: { name: input.name, description: input.description ?? null },
    include: { _count: { select: { users: true, role_permissions: true } } },
  });

  await writeAuditLog({
    userId: user.id,
    action: "CREATE",
    module: "ROLE",
    targetType: "role",
    targetId: created.id.toString(),
    result: "SUCCESS",
    request,
  });

  return toRoleDto(created);
}

export async function updateRole(
  id: bigint,
  input: UpdateRoleInput,
  user: AuthUser,
  request: NextRequest,
): Promise<RoleDto> {
  const existing = await prisma.roles.findUnique({ where: { id } });
  if (!existing) throw errors.notFound("Role not found");

  if (input.name && input.name !== existing.name) {
    if (await prisma.roles.findUnique({ where: { name: input.name } })) {
      throw errors.conflict("Role name already exists");
    }
  }

  const updated = await prisma.roles.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
    },
    include: { _count: { select: { users: true, role_permissions: true } } },
  });

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "ROLE",
    targetType: "role",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });

  return toRoleDto(updated);
}

export async function deleteRole(id: bigint, user: AuthUser, request: NextRequest): Promise<void> {
  const existing = await prisma.roles.findUnique({
    where: { id },
    include: { _count: { select: { users: true } } },
  });
  if (!existing) throw errors.notFound("Role not found");

  if (PROTECTED_ROLES.includes(existing.name)) {
    throw new AppError(409, "PROTECTED_ROLE", "System roles cannot be deleted");
  }
  if (existing._count.users > 0) {
    throw new AppError(409, "ROLE_HAS_USERS", "Cannot delete a role that has users assigned");
  }

  await prisma.roles.delete({ where: { id } });

  await writeAuditLog({
    userId: user.id,
    action: "DELETE",
    module: "ROLE",
    targetType: "role",
    targetId: id.toString(),
    result: "SUCCESS",
    request,
  });
}

export async function assignPermission(
  roleId: bigint,
  input: AssignPermissionInput,
  user: AuthUser,
  request: NextRequest,
) {
  const role = await prisma.roles.findUnique({ where: { id: roleId } });
  if (!role) throw new AppError(404, "ROLE_NOT_FOUND", "Role not found");

  if (role.name === "Super Admin") {
    throw new AppError(409, "CANNOT_MODIFY_SUPER_ADMIN", "Super Admin permissions cannot be modified");
  }

  const permission = await prisma.permissions.findUnique({ where: { id: BigInt(input.permissionId) } });
  if (!permission) throw new AppError(404, "PERMISSION_NOT_FOUND", "Permission not found");

  const existing = await prisma.role_permissions.findUnique({
    where: {
      role_id_permission_id: { role_id: roleId, permission_id: BigInt(input.permissionId) },
    },
  });
  if (existing) {
    throw new AppError(409, "PERMISSION_ALREADY_ASSIGNED", "Permission is already assigned to this role");
  }

  await prisma.role_permissions.create({
    data: { role_id: roleId, permission_id: BigInt(input.permissionId) },
  });

  await writeAuditLog({
    userId: user.id,
    action: "ASSIGN_PERMISSION",
    module: "ROLE",
    targetType: "role_permission",
    targetId: `${roleId}:${input.permissionId}`,
    result: "SUCCESS",
    metadata: { permission: permission.name },
    request,
  });

  return { roleId, permissionId: BigInt(input.permissionId), permissionName: permission.name };
}

export async function removePermission(
  roleId: bigint,
  permissionId: bigint,
  user: AuthUser,
  request: NextRequest,
) {
  const role = await prisma.roles.findUnique({ where: { id: roleId } });
  if (!role) throw new AppError(404, "ROLE_NOT_FOUND", "Role not found");

  if (role.name === "Super Admin") {
    throw new AppError(409, "CANNOT_MODIFY_SUPER_ADMIN", "Super Admin permissions cannot be modified");
  }

  const permission = await prisma.permissions.findUnique({ where: { id: permissionId } });
  if (!permission) throw new AppError(404, "PERMISSION_NOT_FOUND", "Permission not found");

  const existing = await prisma.role_permissions.findUnique({
    where: { role_id_permission_id: { role_id: roleId, permission_id: permissionId } },
  });
  if (!existing) {
    throw new AppError(404, "PERMISSION_NOT_ASSIGNED", "Permission is not assigned to this role");
  }

  await prisma.role_permissions.delete({
    where: { role_id_permission_id: { role_id: roleId, permission_id: permissionId } },
  });

  await writeAuditLog({
    userId: user.id,
    action: "REMOVE_PERMISSION",
    module: "ROLE",
    targetType: "role_permission",
    targetId: `${roleId}:${permissionId}`,
    result: "SUCCESS",
    metadata: { permission: permission.name },
    request,
  });

  return { roleId, permissionId, permissionName: permission.name };
}
