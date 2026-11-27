import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { auth } from "@/lib/auth";
import { getAdminSql } from "@/lib/db";
import { chunkMarkdown, embedText } from "@/lib/rag";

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
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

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
      // fall back to local files if DB not migrated yet
    }
  }

  // Local file fallback (read-only preview when DB is not connected yet)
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
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sql = getAdminSql();
  if (!sql) {
    return NextResponse.json({ error: "Database not configured (DATABASE_URL missing)" }, { status: 503 });
  }

  try {
    const body = (await req.json()) as {
      slug?: string;
      title?: string;
      category?: string;
      content?: string;
    };

    const rawName = (body.slug || "").trim();
    const content = (body.content || "").trim();
    const category = (body.category || "general").trim();

    if (!rawName || !content) {
      return NextResponse.json({ error: "File name and content are required" }, { status: 400 });
    }

    const slug = rawName.endsWith(".md") ? rawName : `${rawName}.md`;
    const title = (body.title || /^#\s+(.+)$/m.exec(content)?.[1] || slug.replace(/\.md$/, "")).trim();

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
      const vec = await embedText(`${chunk.heading}\n${chunk.content}`);
      const vecLiteral = vec ? `[${vec.join(",")}]` : null;
      await sql`
        INSERT INTO chunks (document_id, chunk_index, heading, content, token_estimate, embedding)
        VALUES (${docId}, ${chunk.chunkIndex}, ${chunk.heading}, ${chunk.content}, ${chunk.tokenEstimate}, ${vecLiteral}::vector)
      `;
    }

    return NextResponse.json({ ok: true, document: { ...doc, chunk_count: chunks.length } });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Upload failed" }, { status: 500 });
  }
}
