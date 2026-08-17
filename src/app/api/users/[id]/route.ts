import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, parseId, readJson } from "@/lib/http";
import { disableUser, getUser, updateUser } from "@/services/user.service";
import { updateUserSchema } from "@/validators/user.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.view");

    const { id } = await params;
    return apiOk(await getUser(parseId(id)));
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.update");

    const { id } = await params;
    const input = updateUserSchema.parse(await readJson(request));

    return apiOk(await updateUser(parseId(id), input, user, request));
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.disable");

    const { id } = await params;
    return apiOk(await disableUser(parseId(id), user, request));
  } catch (error) {
    return handleError(error);
  }
}
