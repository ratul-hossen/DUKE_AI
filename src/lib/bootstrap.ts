import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getAdminSql } from "./db";
import { chunkMarkdown, embedText, EMBEDDING_DIM } from "./rag";
import { DEFAULT_BRANDING, DEFAULT_GREETING } from "./settings";

const CATEGORY_MAP: Record<string, string> = {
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

let bootstrapPromise: Promise<void> | null = null;

/**
 * Automatically creates Neon tables (settings, documents, chunks + pgvector + tsvector)
 * and seeds identity.json + branding + 21 learning_data/*.md files if the DB is empty.
 * Only called from admin routes (never public chat/config routes).
 */
export async function ensureDatabaseReady(): Promise<void> {
  const sql = getAdminSql();
  if (!sql) return;

  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap(sql).catch((err) => {
      // Reset so a transient network error can retry on next request
      bootstrapPromise = null;
      console.error("[Duke AI] Auto-bootstrap failed:", err);
    });
  }

  return bootstrapPromise;
}

async function runBootstrap(sql: NonNullable<ReturnType<typeof getAdminSql>>) {
  // 1. Check if tables already exist
  const check = (await sql`SELECT to_regclass('public.documents') AS reg`) as Array<{ reg: string | null }>;
  if (!check[0]?.reg) {
    await sql`CREATE EXTENSION IF NOT EXISTS vector`;

    await sql`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS documents (
        id SERIAL PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        content TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        content_hash TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS idx_documents_category ON documents (category)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_documents_enabled ON documents (enabled)`;

    await sql`
      CREATE TABLE IF NOT EXISTS chunks (
        id SERIAL PRIMARY KEY,
        document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL,
        heading TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL,
        token_estimate INTEGER NOT NULL DEFAULT 0,
        embedding vector(768),
        tsv tsvector GENERATED ALWAYS AS (
          to_tsvector('english', coalesce(heading, '') || ' ' || content)
        ) STORED,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON chunks (document_id)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_chunks_tsv ON chunks USING GIN (tsv)`;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_chunks_document_chunk
      ON chunks (document_id, chunk_index)
    `;

    try {
      await sql`
        CREATE INDEX IF NOT EXISTS idx_chunks_embedding
        ON chunks USING hnsw (embedding vector_cosine_ops)
      `;
    } catch {
      try {
        await sql`
          CREATE INDEX IF NOT EXISTS idx_chunks_embedding
          ON chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 10)
        `;
      } catch {
        // FTS index still works even without vector index
      }
    }
  }

  // 2. Seed settings if empty
  const settingsCount = (await sql`SELECT COUNT(*)::int AS cnt FROM settings`) as Array<{ cnt: number }>;
  if ((settingsCount[0]?.cnt ?? 0) === 0) {
    try {
      const identityPath = path.resolve(process.cwd(), "database/identity.json");
      const identityJson = JSON.parse(fs.readFileSync(identityPath, "utf-8"));
      await sql`
        INSERT INTO settings (key, value)
        VALUES ('identity', ${JSON.stringify(identityJson)}::jsonb)
        ON CONFLICT (key) DO NOTHING
      `;
    } catch {
      // ignore if file unavailable
    }

    await sql`
      INSERT INTO settings (key, value)
      VALUES ('branding', ${JSON.stringify({ ...DEFAULT_BRANDING, greeting: DEFAULT_GREETING })}::jsonb)
      ON CONFLICT (key) DO NOTHING
    `;
  }

  // 3. Seed documents & chunks if empty
  const docCount = (await sql`SELECT COUNT(*)::int AS cnt FROM documents`) as Array<{ cnt: number }>;
  if ((docCount[0]?.cnt ?? 0) === 0) {
    const dataDir = path.resolve(process.cwd(), "database/learning_data");
    if (!fs.existsSync(dataDir)) return;

    const files = fs.readdirSync(dataDir).filter((f) => f.endsWith(".md")).sort();
    const deadline = Date.now() + 18_000; // stay well within serverless timeout

    for (const file of files) {
      const content = fs.readFileSync(path.join(dataDir, file), "utf-8");
      const title = /^#\s+(.+)$/m.exec(content)?.[1]?.trim() || file.replace(/\.md$/, "");
      const category = CATEGORY_MAP[file] || "general";
      const hash = crypto.createHash("sha256").update(content).digest("hex");

      const docRows = await sql`
        INSERT INTO documents (slug, title, category, content, enabled, content_hash)
        VALUES (${file}, ${title}, ${category}, ${content}, true, ${hash})
        ON CONFLICT (slug) DO UPDATE
          SET title = EXCLUDED.title,
              category = EXCLUDED.category,
              content = EXCLUDED.content,
              content_hash = EXCLUDED.content_hash,
              updated_at = NOW()
        RETURNING id
      `;
      const docId = Number(docRows[0].id);
      const chunks = chunkMarkdown(content);

      // Embed chunks in parallel if time & Gemini keys allow; otherwise FTS works immediately
      const vectors = await Promise.all(
        chunks.map(async (c) => {
          if (Date.now() > deadline) return null;
          const vec = await embedText(`${c.heading}\n${c.content}`, "document");
          return vec && vec.length === EMBEDDING_DIM ? `[${vec.join(",")}]` : null;
        })
      );

      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        const vecLiteral = vectors[i];
        await sql`
          INSERT INTO chunks (document_id, chunk_index, heading, content, token_estimate, embedding)
          VALUES (${docId}, ${c.chunkIndex}, ${c.heading}, ${c.content}, ${c.tokenEstimate}, ${vecLiteral}::vector)
          ON CONFLICT (document_id, chunk_index) DO UPDATE
            SET heading = EXCLUDED.heading,
                content = EXCLUDED.content,
                token_estimate = EXCLUDED.token_estimate,
                embedding = EXCLUDED.embedding
        `;
      }
    }
  }
}
