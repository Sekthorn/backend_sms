import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, jsonResponse, parseId, readJson } from "@/lib/http";
import { deactivatePosition, getPositionById, updatePosition } from "@/services/position.service";
import { updatePositionSchema } from "@/validators/position.schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "department.view");

    const { id } = await params;
    return apiOk(await getPositionById(parseId(id)));
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "department.update");

    const { id } = await params;
    const input = updatePositionSchema.parse(await readJson(request));

    return apiOk(await updatePosition(parseId(id), input, user, request));
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "department.delete");

    const { id } = await params;
    await deactivatePosition(parseId(id), user, request);
    return jsonResponse({ success: true, message: "Position deactivated successfully" });
  } catch (error) {
    return handleError(error);
  }
}
