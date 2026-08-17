import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError } from "@/lib/http";
import { getAttendanceTrend } from "@/services/report.service";
import { attendanceTrendQuerySchema } from "@/validators/report.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "report.view");

    const query = attendanceTrendQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    return apiOk(await getAttendanceTrend(query));
  } catch (error) {
    return handleError(error);
  }
}
