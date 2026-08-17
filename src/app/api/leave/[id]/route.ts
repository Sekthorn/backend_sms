import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, parseId, readJson } from "@/lib/http";
import { getLeave, updateLeave } from "@/services/leave.service";
import { updateLeaveSchema } from "@/validators/leave.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "leave.view");

    const { id } = await params;
    return apiOk(await getLeave(parseId(id), user));
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "leave.view");

    const { id } = await params;
    const input = updateLeaveSchema.parse(await readJson(request));

    return apiOk(await updateLeave(parseId(id), input, user, request));
  } catch (error) {
    return handleError(error);
  }
}
