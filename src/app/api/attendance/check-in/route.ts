import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, readJson } from "@/lib/http";
import { checkIn } from "@/services/attendance.service";
import { checkInSchema } from "@/validators/attendance.schema";

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "attendance.create");

    const body = await readJson(request);
    const input = checkInSchema.parse(body);

    const attendance = await checkIn(input, user, request);
    return apiOk(attendance, 201);
  } catch (error) {
    return handleError(error);
  }
}
