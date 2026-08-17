import { prisma } from "@/lib/prisma";
import { errors } from "@/lib/errors";
import type { AuthUser } from "@/types/auth";

const documentInclude = {
  users: { select: { id: true, username: true } },
} as const;

export interface DocumentDto {
  id: bigint;
  documentType: string;
  fileName: string;
  mimeType: string | null;
  fileSize: bigint | null;
  uploadedAt: Date;
  uploader: { id: bigint; username: string } | null;
}

export async function listStaffDocuments(staffId: bigint, user: AuthUser): Promise<DocumentDto[]> {
  if (user.roleName === "Staff" && staffId !== user.staffId) {
    throw errors.forbidden("You can only access your own documents");
  }

  const staff = await prisma.staff.findUnique({ where: { id: staffId }, select: { id: true } });
  if (!staff) throw errors.notFound("Staff not found");

  const rows = await prisma.documents.findMany({
    where: { staff_id: staffId },
    include: documentInclude,
    orderBy: { uploaded_at: "desc" },
  });

  return rows.map((r) => ({
    id: r.id,
    documentType: r.document_type,
    fileName: r.file_name,
    mimeType: r.mime_type,
    fileSize: r.file_size,
    uploadedAt: r.uploaded_at,
    uploader: r.users ? { id: r.users.id, username: r.users.username } : null,
  }));
}
