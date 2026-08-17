import type { NextRequest } from "next/server";
import { AUTH_COOKIE, expiresInSeconds, getJwtExpiresIn } from "@/lib/auth";
import { apiOk, handleError, readJson } from "@/lib/http";
import { login } from "@/services/auth.service";
import { loginSchema } from "@/validators/auth.schema";

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request);
    const input = loginSchema.parse(body);

    const { token, user } = await login(input, request);

    const response = apiOk(user);
    response.cookies.set(AUTH_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: expiresInSeconds(getJwtExpiresIn()),
    });
    return response;
  } catch (error) {
    return handleError(error);
  }
}
