import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, jsonResponse, parseId, readJson } from "@/lib/http";
import {
  deactivateLeaveType,
  getLeaveTypeById,
  updateLeaveType,
} from "@/services/leave-type.service";
import { updateLeaveTypeSchema } from "@/validators/leave.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "leave.view");

    const { id } = await params;
    return apiOk(await getLeaveTypeById(parseId(id)));
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "settings.update");

    const { id } = await params;
    const input = updateLeaveTypeSchema.parse(await readJson(request));

    return apiOk(await updateLeaveType(parseId(id), input, user, request));
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "settings.update");

    const { id } = await params;
    await deactivateLeaveType(parseId(id), user, request);
    return jsonResponse({ success: true, message: "Leave type deactivated successfully" });
  } catch (error) {
    return handleError(error);
  }
}
