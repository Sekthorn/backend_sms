import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, apiPaginated, handleError, readJson } from "@/lib/http";
import { createLeave, listLeave } from "@/services/leave.service";
import { createLeaveSchema, leaveListQuerySchema } from "@/validators/leave.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "leave.view");

    const query = leaveListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await listLeave(query, user);

    return apiPaginated(result.data, result.pagination);
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "leave.create");

    const body = await readJson(request);
    const input = createLeaveSchema.parse(body);

    const leave = await createLeave(input, user, request);
    return apiOk(leave, 201);
  } catch (error) {
    return handleError(error);
  }
}
