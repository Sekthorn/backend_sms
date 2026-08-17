import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError } from "@/lib/http";
import { getAttendanceSummary } from "@/services/attendance.service";
import { attendanceSummaryQuerySchema } from "@/validators/attendance.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "attendance.view");

    const query = attendanceSummaryQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    return apiOk(await getAttendanceSummary(query));
  } catch (error) {
    return handleError(error);
  }
}
