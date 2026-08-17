import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, readJson } from "@/lib/http";
import { createRole, getRoles } from "@/services/role.service";
import { createRoleSchema } from "@/validators/role.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.view");

    return apiOk(await getRoles());
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.create");

    const body = await readJson(request);
    const input = createRoleSchema.parse(body);

    return apiOk(await createRole(input, user, request), 201);
  } catch (error) {
    return handleError(error);
  }
}
