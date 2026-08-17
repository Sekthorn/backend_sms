import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, jsonResponse, parseId, readJson } from "@/lib/http";
import { deactivateStaff, getStaff, updateStaff } from "@/services/staff.service";
import { updateStaffSchema } from "@/validators/staff.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "staff.view");

    const { id } = await params;
    const staff = await getStaff(parseId(id), user);
    return apiOk(staff);
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "staff.update");

    const { id } = await params;
    const body = await readJson(request);
    const input = updateStaffSchema.parse(body);

    const staff = await updateStaff(parseId(id), input, user, request);
    return apiOk(staff);
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "staff.delete");

    const { id } = await params;
    await deactivateStaff(parseId(id), user, request);
    return jsonResponse({ success: true, message: "Staff member deactivated successfully" });
  } catch (error) {
    return handleError(error);
  }
}
