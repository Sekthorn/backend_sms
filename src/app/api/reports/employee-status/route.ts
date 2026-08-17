import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError } from "@/lib/http";
import { getEmployeeStatusReport } from "@/services/report.service";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "report.view");

    return apiOk(await getEmployeeStatusReport());
  } catch (error) {
    return handleError(error);
  }
}
