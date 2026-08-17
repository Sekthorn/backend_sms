import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, apiPaginated, handleError, readJson } from "@/lib/http";
import { createAttendance, listAttendance } from "@/services/attendance.service";
import {
  attendanceListQuerySchema,
  createAttendanceSchema,
} from "@/validators/attendance.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "attendance.view");

    const query = attendanceListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await listAttendance(query, user);

    return apiPaginated(result.data, result.pagination);
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "attendance.create");

    const body = await readJson(request);
    const input = createAttendanceSchema.parse(body);

    const attendance = await createAttendance(input, user, request);
    return apiOk(attendance, 201);
  } catch (error) {
    return handleError(error);
  }
}
