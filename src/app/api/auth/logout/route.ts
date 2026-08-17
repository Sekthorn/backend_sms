import type { NextRequest } from "next/server";
import { AUTH_COOKIE, getCurrentUser } from "@/lib/auth";
import { handleError, jsonResponse } from "@/lib/http";
import { logout } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser(request);
    await logout(user, request);

    const response = jsonResponse({ success: true, message: "Logged out successfully" });
    response.cookies.set(AUTH_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    return handleError(error);
  }
}
