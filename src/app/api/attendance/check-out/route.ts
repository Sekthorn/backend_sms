import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, readJson } from "@/lib/http";
import { checkOut } from "@/services/attendance.service";
import { checkOutSchema } from "@/validators/attendance.schema";

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    // Check-out completes a check-in the employee created themselves; it is
    // gated by the same permission as check-in. The service scopes Staff to
    // their own record, and privileged roles to the supplied staffId.
    requirePermission(user, "attendance.create");

    const body = await readJson(request);
    const input = checkOutSchema.parse(body);

    const attendance = await checkOut(input, user, request);
    return apiOk(attendance);
  } catch (error) {
    return handleError(error);
  }
}
