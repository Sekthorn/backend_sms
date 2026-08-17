import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, readJson } from "@/lib/http";
import { getOrganizationSettings, updateOrganizationSettings } from "@/services/settings.service";
import { organizationSettingsSchema } from "@/validators/settings.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "settings.view");

    return apiOk(await getOrganizationSettings());
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "settings.update");

    const body = await readJson(request);
    const input = organizationSettingsSchema.parse(body);

    return apiOk(await updateOrganizationSettings(input, user, request));
  } catch (error) {
    return handleError(error);
  }
}
