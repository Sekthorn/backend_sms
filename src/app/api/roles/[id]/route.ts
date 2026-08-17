import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, jsonResponse, parseId, readJson } from "@/lib/http";
import { deleteRole, getRoleById, updateRole } from "@/services/role.service";
import { updateRoleSchema } from "@/validators/role.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.view");

    const { id } = await params;
    return apiOk(await getRoleById(parseId(id)));
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.update");

    const { id } = await params;
    const input = updateRoleSchema.parse(await readJson(request));

    return apiOk(await updateRole(parseId(id), input, user, request));
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.update");

    const { id } = await params;
    await deleteRole(parseId(id), user, request);
    return jsonResponse({ success: true, message: "Role deleted successfully" });
  } catch (error) {
    return handleError(error);
  }
}
