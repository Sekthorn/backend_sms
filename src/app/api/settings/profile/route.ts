import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { apiOk, handleError, readJson } from "@/lib/http";
import { getProfile, updateProfile } from "@/services/settings.service";
import { profileUpdateSchema } from "@/validators/settings.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    return apiOk(await getProfile(user));
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireAuth(request);

    const body = await readJson(request);
    const input = profileUpdateSchema.parse(body);

    return apiOk(await updateProfile(user, input, request));
  } catch (error) {
    return handleError(error);
  }
}
