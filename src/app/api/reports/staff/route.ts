import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiPaginated, handleError } from "@/lib/http";
import { getStaffReport } from "@/services/report.service";
import { staffReportQuerySchema } from "@/validators/report.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "report.view");

    const query = staffReportQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await getStaffReport(query);

    return apiPaginated(result.data, result.pagination);
  } catch (error) {
    return handleError(error);
  }
}
