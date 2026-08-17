import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, readJson } from "@/lib/http";
import { AppError } from "@/lib/errors";
import { writeAuditLog } from "@/lib/audit";

const updateSettingsSchema = z.object({
  settings: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(100),
        value: z.string().nullable().optional(),
        description: z.string().trim().max(255).nullable().optional(),
      }),
    )
    .min(1),
});

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "settings.view");

    const rows = await prisma.system_settings.findMany({
      where: { setting_key: { not: { startsWith: "user." } } },
      orderBy: { setting_key: "asc" },
    });
    return apiOk(
      rows.map((r) => ({
        id: r.id,
        key: r.setting_key,
        value: r.setting_value,
        description: r.description,
        updatedBy: r.updated_by,
        updatedAt: r.updated_at,
      })),
    );
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "settings.update");

    const body = await readJson(request);
    const { settings } = updateSettingsSchema.parse(body);

    // Per-user notification keys are owned through /settings/notifications; the
    // generic endpoint must not overwrite them (or any other `user.*` key).
    for (const setting of settings) {
      if (setting.key.startsWith("user.")) {
        throw new AppError(
          422,
          "VALIDATION_ERROR",
          "Per-user settings must be updated through their dedicated endpoint",
        );
      }
    }

    const updated = [];
    for (const setting of settings) {
      const row = await prisma.system_settings.upsert({
        where: { setting_key: setting.key },
        update: {
          setting_value: setting.value ?? null,
          ...(setting.description !== undefined ? { description: setting.description } : {}),
          updated_by: user.id,
        },
        create: {
          setting_key: setting.key,
          setting_value: setting.value ?? null,
          description: setting.description ?? null,
          updated_by: user.id,
        },
      });
      updated.push({ key: row.setting_key, value: row.setting_value, description: row.description });
    }

    await writeAuditLog({
      userId: user.id,
      action: "UPDATE",
      module: "SETTINGS",
      result: "SUCCESS",
      metadata: { keys: settings.map((s) => s.key) },
      request,
    });

    return apiOk(updated);
  } catch (error) {
    return handleError(error);
  }
}
