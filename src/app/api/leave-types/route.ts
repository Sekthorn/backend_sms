import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, readJson } from "@/lib/http";
import { createLeaveType, getLeaveTypes } from "@/services/leave-type.service";
import { createLeaveTypeSchema, leaveTypeListQuerySchema } from "@/validators/leave.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "leave.view");

    const query = leaveTypeListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    return apiOk(await getLeaveTypes(query.status));
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "settings.update");

    const body = await readJson(request);
    const input = createLeaveTypeSchema.parse(body);

    return apiOk(await createLeaveType(input, user, request), 201);
  } catch (error) {
    return handleError(error);
  }
}
