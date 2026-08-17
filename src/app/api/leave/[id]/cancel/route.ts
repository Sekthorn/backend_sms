import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, parseId } from "@/lib/http";
import { cancelLeave } from "@/services/leave.service";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "leave.create");

    const { id } = await params;
    return apiOk(await cancelLeave(parseId(id), user, request));
  } catch (error) {
    return handleError(error);
  }
}
