import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, parseId, readJson } from "@/lib/http";
import { getAttendance, updateAttendance } from "@/services/attendance.service";
import { updateAttendanceSchema } from "@/validators/attendance.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "attendance.view");

    const { id } = await params;
    return apiOk(await getAttendance(parseId(id), user));
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "attendance.update");

    const { id } = await params;
    const input = updateAttendanceSchema.parse(await readJson(request));

    return apiOk(await updateAttendance(parseId(id), input, user, request));
  } catch (error) {
    return handleError(error);
  }
}
