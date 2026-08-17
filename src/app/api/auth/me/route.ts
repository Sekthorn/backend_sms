import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { apiOk, handleError } from "@/lib/http";
import { toSafeUser } from "@/services/auth.service";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    return apiOk(toSafeUser(user));
  } catch (error) {
    return handleError(error);
  }
}
