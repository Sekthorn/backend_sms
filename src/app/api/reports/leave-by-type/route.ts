import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError } from "@/lib/http";
import { getLeaveByType } from "@/services/report.service";
import { leaveByTypeQuerySchema } from "@/validators/report.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "report.view");

    const query = leaveByTypeQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    return apiOk(await getLeaveByType(query));
  } catch (error) {
    return handleError(error);
  }
}
