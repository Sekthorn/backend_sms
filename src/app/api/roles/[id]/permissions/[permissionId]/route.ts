import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, parseId } from "@/lib/http";
import { removePermission } from "@/services/role.service";

type Context = { params: Promise<{ id: string; permissionId: string }> };

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.update");

    const { id, permissionId } = await params;
    return apiOk(await removePermission(parseId(id), parseId(permissionId), user, request));
  } catch (error) {
    return handleError(error);
  }
}
