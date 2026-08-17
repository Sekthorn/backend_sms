import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, apiPaginated, handleError, readJson } from "@/lib/http";
import { createPosition, listPositions } from "@/services/position.service";
import { createPositionSchema, positionListQuerySchema } from "@/validators/position.schema";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "department.view");

    const query = positionListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await listPositions(query);

    return apiPaginated(result.data, result.pagination);
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "department.create");

    const body = await readJson(request);
    const input = createPositionSchema.parse(body);

    const position = await createPosition(input, user, request);
    return apiOk(position, 201);
  } catch (error) {
    return handleError(error);
  }
}
