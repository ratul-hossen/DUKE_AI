import { NextResponse } from "next/server";
import { getAdminSql } from "@/lib/db";
import {
  requireAdmin,
  badRequest,
  serverError,
  byteLength,
  isValidCategory,
} from "@/lib/adminApi";
import { chunkMarkdown, embedText } from "@/lib/rag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_CONTENT_BYTES = 400_000;

type Sql = NonNullable<ReturnType<typeof getAdminSql>>;

async function reindexDocument(sql: Sql, docId: number, content: string) {
  await sql`DELETE FROM chunks WHERE document_id = ${docId}`;
  const chunks = chunkMarkdown(content);
  for (const chunk of chunks) {
    const vec = await embedText(`${chunk.heading}\n${chunk.content}`, "document");
    const vecLiteral = vec ? `[${vec.join(",")}]` : null;
    await sql`
      INSERT INTO chunks (document_id, chunk_index, heading, content, token_estimate, embedding)
      VALUES (${docId}, ${chunk.chunkIndex}, ${chunk.heading}, ${chunk.content}, ${chunk.tokenEstimate}, ${vecLiteral}::vector)
    `;
  }
  return chunks.length;
}

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const { id } = await params;
  const docId = parseId(id);
  if (!docId) return badRequest("Invalid document id.");

  const sql = getAdminSql();
  if (!sql) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  const rows = await sql`
    SELECT id, slug, title, category, content, enabled, updated_at
    FROM documents WHERE id = ${docId} LIMIT 1
  `;
  if (rows.length === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ document: rows[0] });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const { id } = await params;
  const docId = parseId(id);
  if (!docId) return badRequest("Invalid document id.");

  const sql = getAdminSql();
  if (!sql) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  try {
    const raw = await req.text();
    if (byteLength(raw) > MAX_CONTENT_BYTES + 20_000) {
      return NextResponse.json({ error: "Document is too large (max 400 KB)." }, { status: 413 });
    }

    const body = JSON.parse(raw) as {
      category?: string;
      enabled?: boolean;
      content?: string;
      title?: string;
      reindex?: boolean;
    };

    const existing = await sql`
      SELECT id, title, category, content, enabled FROM documents WHERE id = ${docId} LIMIT 1
    `;
    if (existing.length === 0) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const nextCategory = isValidCategory(body.category)
      ? body.category
      : (existing[0].category as string);
    const nextEnabled =
      typeof body.enabled === "boolean" ? body.enabled : (existing[0].enabled as boolean);
    const nextContent =
      typeof body.content === "string" ? body.content : (existing[0].content as string);
    const nextTitle = (
      body.title ??
      (typeof body.content === "string"
        ? /^#\s+(.+)$/m.exec(nextContent)?.[1]?.trim() || (existing[0].title as string)
        : (existing[0].title as string))
    ).slice(0, 200);

    if (byteLength(nextContent) > MAX_CONTENT_BYTES) {
      return NextResponse.json({ error: "Document is too large (max 400 KB)." }, { status: 413 });
    }

    await sql`
      UPDATE documents
      SET title = ${nextTitle},
          category = ${nextCategory},
          enabled = ${nextEnabled},
          content = ${nextContent},
          updated_at = NOW()
      WHERE id = ${docId}
    `;

    let chunkCount: number | undefined;
    if (typeof body.content === "string" || body.reindex) {
      chunkCount = await reindexDocument(sql, docId, nextContent);
    }

    return NextResponse.json({ ok: true, chunk_count: chunkCount });
  } catch (err) {
    if (err instanceof SyntaxError) return badRequest("Invalid JSON payload.");
    return serverError(err, "Update failed");
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const { id } = await params;
  const docId = parseId(id);
  if (!docId) return badRequest("Invalid document id.");

  const sql = getAdminSql();
  if (!sql) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  await sql`DELETE FROM documents WHERE id = ${docId}`;
  return NextResponse.json({ ok: true });
}
