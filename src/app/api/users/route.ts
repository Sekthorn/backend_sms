import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, apiPaginated, handleError, readJson } from "@/lib/http";
import { createUser, listUsers } from "@/services/user.service";
import { createUserSchema, userListQuerySchema } from "@/validators/user.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.view");

    const query = userListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await listUsers(query);

    return apiPaginated(result.data, result.pagination);
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.create");

    const body = await readJson(request);
    const input = createUserSchema.parse(body);

    const created = await createUser(input, user, request);
    return apiOk(created, 201);
  } catch (error) {
    return handleError(error);
  }
}
