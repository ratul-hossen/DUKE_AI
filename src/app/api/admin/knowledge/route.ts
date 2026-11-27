import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { getAdminSql } from "@/lib/db";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import {
  requireAdmin,
  badRequest,
  serverError,
  byteLength,
  isValidCategory,
  normaliseSlug,
} from "@/lib/adminApi";
import { chunkMarkdown, embedText } from "@/lib/rag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_CONTENT_BYTES = 400_000;

const FALLBACK_CATEGORY_MAP: Record<string, string> = {
  "award_framework.md": "award_levels",
  "award_framework_and_requirements.md": "award_levels",
  "award_benefits.md": "award_levels",
  "voluntary_service_section.md": "programme_sections",
  "skills_section.md": "programme_sections",
  "physical_recreation_section.md": "programme_sections",
  "adventurous_journey_section.md": "programme_sections",
  "gold_residential_project.md": "programme_sections",
  "activity_organizer_form.md": "programme_sections",
  "health_and_safety_policy.md": "policies_safeguarding",
  "privacy_policy.md": "policies_safeguarding",
  "data_protection_policy.md": "policies_safeguarding",
  "safeguarding_and_code_of_conduct.md": "policies_safeguarding",
  "serious_incident_reporting_policy.md": "policies_safeguarding",
  "adults_delivering_award_policy.md": "policies_safeguarding",
  "code_of_conduct.md": "policies_safeguarding",
  "FAQ.md": "general",
  "history_and_founder.md": "general",
  "governance_trustees_and_leadership.md": "general",
  "award_leader_and_coordinator_roles.md": "general",
  "office_of_students_affairs.md": "dsa",
};

export async function GET() {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  await ensureDatabaseReady();
  const sql = getAdminSql();
  if (sql) {
    try {
      const rows = await sql`
        SELECT d.id, d.slug, d.title, d.category, d.enabled,
               octet_length(d.content) AS bytes,
               d.updated_at,
               COUNT(c.id)::int AS chunk_count
        FROM documents d
        LEFT JOIN chunks c ON c.document_id = d.id
        GROUP BY d.id
        ORDER BY d.slug ASC
      `;
      return NextResponse.json({ documents: rows, source: "database" });
    } catch {
      // Fall through to the bundled files when the schema is missing.
    }
  }

  // Read-only preview of the bundled files (used before db:migrate/db:seed).
  try {
    const dir = path.resolve(process.cwd(), "database/learning_data");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
    const docs = files.map((file, idx) => {
      const stat = fs.statSync(path.join(dir, file));
      return {
        id: idx + 1,
        slug: file,
        title: file.replace(/\.md$/, ""),
        category: FALLBACK_CATEGORY_MAP[file] || "general",
        enabled: true,
        bytes: stat.size,
        updated_at: stat.mtime.toISOString(),
        chunk_count: 0,
      };
    });
    return NextResponse.json({ documents: docs, source: "filesystem" });
  } catch {
    return NextResponse.json({ documents: [], source: "empty" });
  }
}

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const sql = getAdminSql();
  if (!sql) {
    return NextResponse.json(
      { error: "Database not configured. Set DATABASE_URL (or ADMIN_DATABASE_URL)." },
      { status: 503 }
    );
  }

  try {
    const raw = await req.text();
    if (byteLength(raw) > MAX_CONTENT_BYTES + 20_000) {
      return NextResponse.json({ error: "Document is too large (max 400 KB)." }, { status: 413 });
    }

    const body = JSON.parse(raw) as {
      slug?: string;
      title?: string;
      category?: string;
      content?: string;
    };

    const slug = normaliseSlug(body.slug || "");
    if (!slug) {
      return badRequest("File name must contain only letters, numbers, dashes or underscores.");
    }

    const content = (body.content || "").trim();
    if (!content) return badRequest("Document content is required.");
    if (byteLength(content) > MAX_CONTENT_BYTES) {
      return NextResponse.json({ error: "Document is too large (max 400 KB)." }, { status: 413 });
    }

    const category = isValidCategory(body.category) ? body.category : "general";
    const title = (
      body.title?.trim() ||
      /^#\s+(.+)$/m.exec(content)?.[1]?.trim() ||
      slug.replace(/\.md$/, "")
    ).slice(0, 200);

    const docRows = await sql`
      INSERT INTO documents (slug, title, category, content, enabled)
      VALUES (${slug}, ${title}, ${category}, ${content}, true)
      ON CONFLICT (slug) DO UPDATE
        SET title = EXCLUDED.title,
            category = EXCLUDED.category,
            content = EXCLUDED.content,
            updated_at = NOW()
      RETURNING id, slug, title, category, enabled, octet_length(content) AS bytes, updated_at
    `;
    const doc = docRows[0];
    const docId = doc.id as number;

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

    return NextResponse.json({ ok: true, document: { ...doc, chunk_count: chunks.length } });
  } catch (err) {
    if (err instanceof SyntaxError) return badRequest("Invalid JSON payload.");
    return serverError(err, "Upload failed");
  }
}
