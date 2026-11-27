import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getAdminSql } from "@/lib/db";
import { chunkMarkdown, embedText } from "@/lib/rag";

async function reindexDocument(sql: NonNullable<ReturnType<typeof getAdminSql>>, docId: number, content: string) {
  await sql`DELETE FROM chunks WHERE document_id = ${docId}`;
  const chunks = chunkMarkdown(content);
  for (const chunk of chunks) {
    const vec = await embedText(`${chunk.heading}\n${chunk.content}`);
    const vecLiteral = vec ? `[${vec.join(",")}]` : null;
    await sql`
      INSERT INTO chunks (document_id, chunk_index, heading, content, token_estimate, embedding)
      VALUES (${docId}, ${chunk.chunkIndex}, ${chunk.heading}, ${chunk.content}, ${chunk.tokenEstimate}, ${vecLiteral}::vector)
    `;
  }
  return chunks.length;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const docId = Number(id);
  const sql = getAdminSql();
  if (!sql) return NextResponse.json({ error: "Database not configured" }, { status: 503 });

  const rows = await sql`SELECT id, slug, title, category, content, enabled, updated_at FROM documents WHERE id = ${docId} LIMIT 1`;
  if (rows.length === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ document: rows[0] });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const docId = Number(id);
  const sql = getAdminSql();
  if (!sql) return NextResponse.json({ error: "Database not configured" }, { status: 503 });

  try {
    const body = (await req.json()) as {
      category?: string;
      enabled?: boolean;
      content?: string;
      title?: string;
      reindex?: boolean;
    };

    const existing = await sql`SELECT id, title, category, content, enabled FROM documents WHERE id = ${docId} LIMIT 1`;
    if (existing.length === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const nextCategory = body.category ?? (existing[0].category as string);
    const nextEnabled = typeof body.enabled === "boolean" ? body.enabled : (existing[0].enabled as boolean);
    const nextContent = typeof body.content === "string" ? body.content : (existing[0].content as string);
    const nextTitle =
      body.title ??
      (typeof body.content === "string"
        ? /^#\s+(.+)$/m.exec(nextContent)?.[1]?.trim() || (existing[0].title as string)
        : (existing[0].title as string));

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
    return NextResponse.json({ error: err instanceof Error ? err.message : "Update failed" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const docId = Number(id);
  const sql = getAdminSql();
  if (!sql) return NextResponse.json({ error: "Database not configured" }, { status: 503 });

  await sql`DELETE FROM documents WHERE id = ${docId}`;
  return NextResponse.json({ ok: true });
}
