import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { handleError, jsonResponse, parseId } from "@/lib/http";
import { getEmployeeLeaveHistory } from "@/services/leave.service";
import { leaveListQuerySchema } from "@/validators/leave.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "leave.view");

    const { id } = await params;
    const query = leaveListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await getEmployeeLeaveHistory(parseId(id), query, user);

    return jsonResponse({
      success: true,
      data: result.data,
      pagination: result.pagination,
      balance: result.balance,
    });
  } catch (error) {
    return handleError(error);
  }
}
