import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { handleError, jsonResponse, parseId } from "@/lib/http";
import { getStaffAttendance } from "@/services/attendance.service";
import { staffAttendanceQuerySchema } from "@/validators/attendance.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "attendance.view");

    const { id } = await params;
    const query = staffAttendanceQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await getStaffAttendance(parseId(id), query, user);

    return jsonResponse({
      success: true,
      summary: result.summary,
      data: result.data,
      pagination: result.pagination,
    });
  } catch (error) {
    return handleError(error);
  }
}
