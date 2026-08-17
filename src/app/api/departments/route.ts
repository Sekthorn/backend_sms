import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, apiPaginated, handleError, readJson } from "@/lib/http";
import { createDepartment, listDepartments } from "@/services/department.service";
import { createDepartmentSchema, departmentListQuerySchema } from "@/validators/department.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "department.view");

    const query = departmentListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await listDepartments(query);

    return apiPaginated(result.data, result.pagination);
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "department.create");

    const body = await readJson(request);
    const input = createDepartmentSchema.parse(body);

    const department = await createDepartment(input, user, request);
    return apiOk(department, 201);
  } catch (error) {
    return handleError(error);
  }
}
