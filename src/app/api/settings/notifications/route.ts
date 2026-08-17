import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { apiOk, handleError, readJson } from "@/lib/http";
import {
  getNotificationSettings,
  updateNotificationSettings,
} from "@/services/settings.service";
import { notificationSettingsSchema } from "@/validators/settings.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    return apiOk(await getNotificationSettings(user));
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireAuth(request);

    const body = await readJson(request);
    const input = notificationSettingsSchema.parse(body);

    return apiOk(await updateNotificationSettings(user, input, request));
  } catch (error) {
    return handleError(error);
  }
}
