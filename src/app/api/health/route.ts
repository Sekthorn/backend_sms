import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    // Verify Prisma can connect to MySQL by executing a trivial query.
    await prisma.$queryRaw`SELECT 1`;

    return NextResponse.json({
      success: true,
      message: "Backend is running",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[health] Database connection failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Backend is running but database connection failed",
        database: "disconnected",
      },
      { status: 500 },
    );
  }
}
