import fs from "node:fs";
import path from "node:path";
import { getPublicSql } from "./db";
import { getAvailableKeys, markKeyFailed } from "./keys";

export interface RetrievedChunk {
  source: string;
  heading: string;
  content: string;
  tokenEstimate: number;
}

export interface ChunkInput {
  chunkIndex: number;
  heading: string;
  content: string;
  tokenEstimate: number;
}

export function chunkMarkdown(markdown: string, maxChars = 1400): ChunkInput[] {
  const lines = markdown.split("\n");
  const chunks: ChunkInput[] = [];
  let currentHeading = "Overview";
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join("\n").trim();
    if (!text) return;
    if (text.length <= maxChars) {
      chunks.push({
        chunkIndex: chunks.length,
        heading: currentHeading,
        content: text,
        tokenEstimate: Math.ceil(text.length / 4),
      });
    } else {
      const paras = text.split(/\n{2,}/);
      let part = "";
      for (const p of paras) {
        if (part && part.length + p.length + 2 > maxChars) {
          chunks.push({
            chunkIndex: chunks.length,
            heading: currentHeading,
            content: part.trim(),
            tokenEstimate: Math.ceil(part.trim().length / 4),
          });
          part = p;
        } else {
          part = part ? `${part}\n\n${p}` : p;
        }
      }
      if (part.trim()) {
        chunks.push({
          chunkIndex: chunks.length,
          heading: currentHeading,
          content: part.trim(),
          tokenEstimate: Math.ceil(part.trim().length / 4),
        });
      }
    }
    buffer = [];
  };

  for (const line of lines) {
    const hMatch = /^#{1,3}\s+(.+)$/.exec(line.trim());
    if (hMatch) {
      flush();
      currentHeading = hMatch[1].trim();
      buffer.push(line);
    } else {
      buffer.push(line);
    }
  }
  flush();
  return chunks;
}

/**
 * Generate a 768-dim embedding using Gemini key rotation.
 */
export async function embedText(text: string): Promise<number[] | null> {
  const keys = getAvailableKeys("gemini");
  for (const key of keys) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "models/text-embedding-004",
            content: { parts: [{ text }] },
          }),
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!res.ok) {
        if (res.status === 429 || res.status === 401 || res.status === 403 || res.status >= 500) {
          markKeyFailed("gemini", key, res.status);
        }
        continue;
      }
      const data = (await res.json()) as { embedding?: { values?: number[] } };
      if (Array.isArray(data.embedding?.values)) {
        return data.embedding.values;
      }
    } catch {
      markKeyFailed("gemini", key, "timeout");
    }
  }
  return null;
}

const MAX_CHUNKS = 4;
const MAX_RAG_TOKENS = 1500;

/**
 * Hybrid retrieval (pgvector cosine + PostgreSQL tsvector FTS, merged via RRF).
 * Strictly read-only SELECT queries. Capped at 3-4 chunks (~1200-1500 tokens)
 * to stay comfortably inside Groq's 8,000 TPM limit.
 */
export async function retrieveContext(query: string): Promise<RetrievedChunk[]> {
  const sql = getPublicSql();
  if (!sql) return [];

  try {
    const embedding = await embedText(query);
    const vecLiteral = embedding ? `[${embedding.join(",")}]` : null;

    // 1. Full-text search candidates
    const ftsRows = (await sql`
      SELECT c.id, d.slug AS source, c.heading, c.content, c.token_estimate,
             ts_rank_cd(c.tsv, plainto_tsquery('english', ${query})) AS score
      FROM chunks c
      JOIN documents d ON d.id = c.document_id
      WHERE d.enabled = true
        AND c.tsv @@ plainto_tsquery('english', ${query})
      ORDER BY score DESC
      LIMIT 10
    `) as Array<{ id: number; source: string; heading: string; content: string; token_estimate: number }>;

    // 2. Vector similarity candidates (if embedding succeeded)
    let vecRows: Array<{ id: number; source: string; heading: string; content: string; token_estimate: number }> = [];
    if (vecLiteral) {
      vecRows = (await sql`
        SELECT c.id, d.slug AS source, c.heading, c.content, c.token_estimate,
               1 - (c.embedding <=> ${vecLiteral}::vector) AS score
        FROM chunks c
        JOIN documents d ON d.id = c.document_id
        WHERE d.enabled = true
          AND c.embedding IS NOT NULL
        ORDER BY c.embedding <=> ${vecLiteral}::vector ASC
        LIMIT 10
      `) as Array<{ id: number; source: string; heading: string; content: string; token_estimate: number }>;
    }

    // 3. Reciprocal Rank Fusion (RRF, k = 60)
    const rrf = new Map<number, { row: RetrievedChunk; score: number }>();
    const addRanked = (
      rows: Array<{ id: number; source: string; heading: string; content: string; token_estimate: number }>
    ) => {
      rows.forEach((r, idx) => {
        const contribution = 1 / (60 + idx + 1);
        const existing = rrf.get(r.id);
        if (existing) {
          existing.score += contribution;
        } else {
          rrf.set(r.id, {
            row: {
              source: r.source,
              heading: r.heading,
              content: r.content,
              tokenEstimate: r.token_estimate || Math.ceil(r.content.length / 4),
            },
            score: contribution,
          });
        }
      });
    };

    addRanked(vecRows);
    addRanked(ftsRows);

    const merged = Array.from(rrf.values())
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.row);

    // 4. Enforce token budget (max 4 chunks, ~1500 tokens)
    const selected: RetrievedChunk[] = [];
    let tokenSum = 0;
    for (const chunk of merged) {
      if (selected.length >= MAX_CHUNKS) break;
      if (selected.length >= 1 && tokenSum + chunk.tokenEstimate > MAX_RAG_TOKENS) break;
      selected.push(chunk);
      tokenSum += chunk.tokenEstimate;
    }

    return selected;
  } catch {
    return [];
  }
}

/**
 * Load Identity JSON from DB `settings` (SELECT only), falling back to local `database/identity.json`.
 */
export async function loadIdentity(): Promise<Record<string, unknown>> {
  const sql = getPublicSql();
  if (sql) {
    try {
      const rows = await sql`SELECT value FROM settings WHERE key = 'identity' LIMIT 1`;
      if (rows.length > 0 && rows[0].value) {
        return rows[0].value as Record<string, unknown>;
      }
    } catch {
      // fall back to local JSON
    }
  }

  try {
    const filePath = path.resolve(process.cwd(), "database/identity.json");
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as Record<string, unknown>;
  } catch {
    return {
      duke_ai_identity: {
        name: "Duke AI",
        full_name: "The Duke of Edinburgh's Award Programme Virtual Assistant",
      },
    };
  }
}

/**
 * Build a concise, token-efficient system prompt from `settings.identity`.
 * Always instructs the assistant to respond in English.
 */
export function buildSystemPrompt(
  identity: Record<string, unknown>,
  ragChunks: RetrievedChunk[],
  webSummary?: string
): string {
  const idObj = (identity.duke_ai_identity as Record<string, unknown>) || {};
  const diuObj = (identity.diu_dofe_programme as Record<string, unknown>) || {};
  const officeObj = (diuObj.office as Record<string, unknown>) || {};
  const rules = Array.isArray(idObj.identity_rules) ? (idObj.identity_rules as string[]) : [];

  const parts: string[] = [
    `You are ${idObj.name || "Duke AI"}, ${idObj.full_name || "The Duke of Edinburgh's Award Programme Support Assistant"} at Daffodil International University (DIU), Bangladesh.`,
    idObj.description ? String(idObj.description) : "",
    rules.length > 0 ? `Identity Rules:\n- ${rules.join("\n- ")}` : "",
    officeObj.name
      ? `Administrative Support: ${officeObj.name} (${officeObj.location || ""}, Phone: ${officeObj.phone || ""}, Email: ${officeObj.email || ""}).`
      : "",
    `Response Rules:
- Always respond in clear, helpful English (unless the user explicitly writes and asks in Bengali, still prefer clear English by default).
- Ground factual DofE answers in the Knowledge Context below. If verified information is missing, say so honestly instead of inventing details.
- For official approvals, registration, or DIU-specific administrative confirmation, refer students to DSA, DIU.`,
  ];

  if (ragChunks.length > 0) {
    const ctx = ragChunks
      .map((c, i) => `[Source ${i + 1}: ${c.source} — ${c.heading}]\n${c.content}`)
      .join("\n\n");
    parts.push(`Knowledge Context:\n${ctx}`);
  }

  if (webSummary) {
    parts.push(`Live Web Search Context:\n${webSummary}`);
  }

  return parts.filter(Boolean).join("\n\n");
}
