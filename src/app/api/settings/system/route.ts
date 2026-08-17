import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, readJson } from "@/lib/http";
import { getSystemSettings, updateSystemSettings } from "@/services/settings.service";
import { systemSettingsSchema } from "@/validators/settings.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "settings.view");

    return apiOk(await getSystemSettings());
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "settings.update");

    const body = await readJson(request);
    const input = systemSettingsSchema.parse(body);

    return apiOk(await updateSystemSettings(input, user, request));
  } catch (error) {
    return handleError(error);
  }
}
