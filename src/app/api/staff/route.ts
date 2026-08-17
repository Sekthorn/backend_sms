import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, apiPaginated, handleError, readJson } from "@/lib/http";
import { createStaff, listStaff } from "@/services/staff.service";
import { createStaffSchema, staffListQuerySchema } from "@/validators/staff.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "staff.view");

    const query = staffListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await listStaff(query, user);

    return apiPaginated(result.data, result.pagination);
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "staff.create");

    const body = await readJson(request);
    const input = createStaffSchema.parse(body);

    const staff = await createStaff(input, user, request);
    return apiOk(staff, 201);
  } catch (error) {
    return handleError(error);
  }
}
