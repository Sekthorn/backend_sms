import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { apiOk, handleError, parseId } from "@/lib/http";
import { listStaffDocuments } from "@/services/document.service";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "staff.view");

    const { id } = await params;
    const documents = await listStaffDocuments(parseId(id), user);

    return apiOk(documents);
  } catch (error) {
    return handleError(error);
  }
}
