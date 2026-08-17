import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, parseId, readJson } from "@/lib/http";
import { assignPermission, getRolePermissions } from "@/services/role.service";
import { assignPermissionSchema } from "@/validators/role.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.view");

    const { id } = await params;
    return apiOk(await getRolePermissions(parseId(id)));
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.update");

    const { id } = await params;
    const input = assignPermissionSchema.parse(await readJson(request));

    return apiOk(await assignPermission(parseId(id), input, user, request));
  } catch (error) {
    return handleError(error);
  }
}
