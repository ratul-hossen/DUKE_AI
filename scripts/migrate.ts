import "dotenv/config";
import { config } from "dotenv";
import path from "node:path";
import { neon } from "@neondatabase/serverless";

// Load .env.local if present (Next.js convention)
config({ path: path.resolve(process.cwd(), ".env.local") });

async function migrate() {
  const url = process.env.ADMIN_DATABASE_URL || process.env.DATABASE_URL;
  if (!url || url.includes("ep-xyz") || url.includes("user:password")) {
    console.error("❌ Missing valid ADMIN_DATABASE_URL or DATABASE_URL in .env.local");
    process.exit(1);
  }

  const sql = neon(url);
  console.log("🚀 Running Neon database migrations...");

  // 1. Enable pgvector extension
  await sql`CREATE EXTENSION IF NOT EXISTS vector`;

  // 2. settings table (key-value JSONB for identity, branding, system)
  await sql`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // 3. documents table (one row per markdown file in knowledge base)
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

  await sql`CREATE INDEX IF NOT EXISTS idx_documents_category ON documents (category)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_documents_enabled ON documents (enabled)`;

  // 4. chunks table (pgvector embedding + tsvector full-text search)
  await sql`
    CREATE TABLE IF NOT EXISTS chunks (
      id SERIAL PRIMARY KEY,
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      heading TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      token_estimate INTEGER NOT NULL DEFAULT 0,
      embedding vector(768),
      tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(heading, '') || ' ' || content)) STORED,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON chunks (document_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_chunks_tsv ON chunks USING GIN (tsv)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_chunks_embedding ON chunks USING hnsw (embedding vector_cosine_ops)`;

  console.log("✅ Migrations complete: settings, documents, chunks (with pgvector + tsvector indexes).");
}

migrate().catch((err) => {
  console.error("❌ Migration failed:", err);
  process.exit(1);
});
