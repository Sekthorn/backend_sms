import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import { handleError, readJson } from "@/lib/http";
import { exportReport } from "@/services/report.service";
import { exportReportSchema } from "@/validators/report.schema";

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    requirePermission(user, "report.export");

    const body = await readJson(request);
    const input = exportReportSchema.parse(body);

    const result = await exportReport(input.reportType, input.format, input.filters, user, request);

    return new NextResponse(result.content, {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "Content-Disposition": `attachment; filename="${result.filename}"`,
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
