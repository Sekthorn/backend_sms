import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError } from "@/lib/http";
import { listPermissions } from "@/services/role.service";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.view");

    return apiOk(await listPermissions());
  } catch (error) {
    return handleError(error);
  }
}
