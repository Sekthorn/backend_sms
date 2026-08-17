import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError } from "@/lib/http";
import { getRecentActivity } from "@/services/report.service";
import { recentActivityQuerySchema } from "@/validators/report.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "report.view");

    const query = recentActivityQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    return apiOk(await getRecentActivity(query.limit));
  } catch (error) {
    return handleError(error);
  }
}
