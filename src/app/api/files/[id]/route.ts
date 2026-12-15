import { readFile } from "fs/promises";
import path from "path";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificates, documents, grades, submissions, assignments } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { UPLOAD_DIR } from "@/lib/files";
import { audit } from "@/lib/notify";

export const dynamic = "force-dynamic";

/** Authorised file download / inline preview. Files are never served statically. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const [doc] = await db.select().from(documents).where(eq(documents.id, Number(id))).limit(1);
  if (!doc) return new Response("Not found", { status: 404 });

  let allowed = doc.ownerId === user.id || user.role === "super_admin" || can(user.role, "grading.view") || can(user.role, "qa.review") || can(user.role, "claims.manage") || can(user.role, "content.view");
  if (!allowed && (doc.kind === "worksheet" || doc.kind === "brief")) allowed = true;
  if (!allowed && user.role === "learner") {
    const [g] = await db.select({ id: grades.id }).from(grades).innerJoin(submissions, eq(submissions.id, grades.submissionId)).where(and(eq(grades.annotatedDocumentId, doc.id), eq(submissions.learnerId, user.id))).limit(1);
    const [c] = await db.select({ id: certificates.id }).from(certificates).where(and(eq(certificates.documentId, doc.id), eq(certificates.learnerId, user.id))).limit(1);
    const [w] = await db.select({ id: assignments.id }).from(assignments).where(eq(assignments.worksheetDocId, doc.id)).limit(1);
    allowed = !!g || !!c || !!w;
  }
  if (!allowed && can(user.role, "learners.view") && doc.kind === "submission") allowed = true;
  if (!allowed) return new Response("Forbidden", { status: 403 });

  try {
    const data = await readFile(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, path.basename(doc.path)));
    const inline = new URL(req.url).searchParams.get("inline") === "1";
    if (!inline) await audit(user.id, "file.download", "document", doc.id);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": doc.mime,
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${doc.filename.replace(/"/g, "")}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=0",
      },
    });
  } catch {
    return new Response("File missing on storage", { status: 404 });
  }
}
