import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiPaginated, handleError, parseId } from "@/lib/http";
import { getStaffAuditActivity } from "@/services/audit.service";

type Context = { params: Promise<{ id: string }> };

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "audit.view");

    const { id } = await params;
    const query = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));
    const result = await getStaffAuditActivity(parseId(id), query, user);

    return apiPaginated(result.data, result.pagination);
  } catch (error) {
    return handleError(error);
  }
}
