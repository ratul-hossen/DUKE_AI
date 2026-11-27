import { config } from "dotenv";
import path from "node:path";
import { neon } from "@neondatabase/serverless";

// Load .env.local if present (Next.js convention).
config({ path: path.resolve(process.cwd(), ".env.local") });
config();

function databaseUrl(): string {
  const url = process.env.ADMIN_DATABASE_URL || process.env.DATABASE_URL;
  if (!url || url.includes("ep-xyz") || url.includes("user:password")) {
    console.error("❌ Missing a valid ADMIN_DATABASE_URL or DATABASE_URL in .env.local");
    process.exit(1);
  }
  return url;
}

async function migrate() {
  const sql = neon(databaseUrl());
  console.log("🚀 Running Neon database migrations...");

  // 1. pgvector extension (required for the embedding column).
  await sql`CREATE EXTENSION IF NOT EXISTS vector`;

  // 2. settings: key-value JSONB for identity, branding and future config.
  await sql`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // 3. documents: one row per knowledge markdown file.
  await sql`
    CREATE TABLE IF NOT EXISTS documents (
      id SERIAL PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      content TEXT NOT NULL,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // Added later so existing databases upgrade in place.
  await sql`ALTER TABLE documents ADD COLUMN IF NOT EXISTS content_hash TEXT`;

  await sql`CREATE INDEX IF NOT EXISTS idx_documents_category ON documents (category)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_documents_enabled ON documents (enabled)`;

  // 4. chunks: pgvector embedding + generated tsvector full-text index.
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

  // HNSW needs pgvector >= 0.5.0. Neon ships a recent version, but fall back
  // gracefully so an older project does not fail the whole migration.
  try {
    await sql`
      CREATE INDEX IF NOT EXISTS idx_chunks_embedding
      ON chunks USING hnsw (embedding vector_cosine_ops)
    `;
    console.log("✅ HNSW vector index ready.");
  } catch (err) {
    console.warn(
      "⚠️  Could not create the HNSW index; falling back to an IVFFlat index.",
      err instanceof Error ? err.message : err
    );
    try {
      await sql`
        CREATE INDEX IF NOT EXISTS idx_chunks_embedding_ivf
        ON chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)
      `;
    } catch (fallbackErr) {
      console.warn(
        "⚠️  Vector index creation failed. Keyword search still works.",
        fallbackErr instanceof Error ? fallbackErr.message : fallbackErr
      );
    }
  }

  console.log("✅ Migrations complete: settings, documents, chunks.");
  console.log("ℹ️  Public routes only run SELECT queries; admin routes and scripts write.");
}

migrate().catch((err) => {
  console.error("❌ Migration failed:", err);
  process.exit(1);
});
