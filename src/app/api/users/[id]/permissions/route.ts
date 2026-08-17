import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, parseId } from "@/lib/http";
import { getUserPermissions } from "@/services/user.service";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.view");

    const { id } = await params;
    return apiOk(await getUserPermissions(parseId(id)));
  } catch (error) {
    return handleError(error);
  }
}
