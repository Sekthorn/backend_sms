import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, parseId, readJson } from "@/lib/http";
import { resetUserPassword } from "@/services/user.service";
import { resetPasswordSchema } from "@/validators/user.schema";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "user.reset_password");

    const { id } = await params;
    const body = await readJson(request);
    const { password } = resetPasswordSchema.parse(body);

    return apiOk(await resetUserPassword(parseId(id), password, user, request));
  } catch (error) {
    return handleError(error);
  }
}
