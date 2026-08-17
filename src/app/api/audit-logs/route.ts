import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiPaginated, handleError } from "@/lib/http";
import { listAuditLogs } from "@/lib/audit";

const auditLogListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  module: z.string().trim().max(50).optional(),
  action: z.string().trim().max(100).optional(),
  result: z.enum(["SUCCESS", "FAILURE"]).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "audit.view");

    const query = auditLogListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await listAuditLogs(query);

    return apiPaginated(result.data, result.pagination);
  } catch (error) {
    return handleError(error);
  }
}
