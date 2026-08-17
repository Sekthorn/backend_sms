import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, parseId, readJson } from "@/lib/http";
import { rejectLeave } from "@/services/leave.service";
import { rejectLeaveSchema } from "@/validators/leave.schema";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "leave.reject");

    const { id } = await params;
    const body = await readJson(request);
    const { reason } = rejectLeaveSchema.parse(body);

    return apiOk(await rejectLeave(parseId(id), reason, user, request));
  } catch (error) {
    return handleError(error);
  }
}
