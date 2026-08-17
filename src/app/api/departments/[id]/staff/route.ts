import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiPaginated, handleError, parseId } from "@/lib/http";
import { getDepartmentStaff } from "@/services/department.service";
import { staffListQuerySchema } from "@/validators/staff.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "department.view");

    const { id } = await params;
    const query = staffListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await getDepartmentStaff(parseId(id), query);

    return apiPaginated(result.data, result.pagination);
  } catch (error) {
    return handleError(error);
  }
}
