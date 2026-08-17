import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError } from "@/lib/http";
import { getLeaveSummary } from "@/services/leave.service";
import { leaveSummaryQuerySchema } from "@/validators/leave.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "leave.view");

    const query = leaveSummaryQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    return apiOk(await getLeaveSummary(query));
  } catch (error) {
    return handleError(error);
  }
}
