import { prisma } from "@/lib/prisma";
import { errors } from "@/lib/errors";
import { listAuditLogs, type AuditLogListQuery } from "@/lib/audit";
import type { AuthUser } from "@/types/auth";

export async function getStaffAuditActivity(
  staffId: bigint,
  query: AuditLogListQuery,
  user: AuthUser,
) {
  if (user.roleName === "Staff" && staffId !== user.staffId) {
    throw errors.forbidden("You can only access your own activity");
  }

  const staff = await prisma.staff.findUnique({ where: { id: staffId }, select: { id: true } });
  if (!staff) throw errors.notFound("Staff not found");

  return listAuditLogs({ ...query, staffId: Number(staffId) });
}
