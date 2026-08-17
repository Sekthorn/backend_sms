import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { apiOk, handleError, readJson } from "@/lib/http";
import { changePassword } from "@/services/settings.service";
import { changePasswordSchema } from "@/validators/settings.schema";

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);

    const body = await readJson(request);
    const input = changePasswordSchema.parse(body);

    return apiOk(await changePassword(user, input, request));
  } catch (error) {
    return handleError(error);
  }
}
