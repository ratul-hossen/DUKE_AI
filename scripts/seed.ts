import { config } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { DEFAULT_BRANDING, DEFAULT_GREETING } from "../src/lib/settings";
import { parseKeyPool } from "../src/lib/keys";

config({ path: path.resolve(process.cwd(), ".env.local") });
config();

const args = new Set(process.argv.slice(2));
const FORCE = args.has("--force");
const PRUNE = args.has("--prune");

const EMBEDDING_MODELS = ["gemini-embedding-001", "text-embedding-004"] as const;
const EMBEDDING_DIM = 768;
const EMBED_CONCURRENCY = 4;

/**
 * Exact mapping of the 21 learning_data/*.md files to the 5 Admin Knowledge groups:
 * award_levels, programme_sections, policies_safeguarding, general, dsa.
 */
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

interface ChunkInput {
  chunkIndex: number;
  heading: string;
  content: string;
  tokenEstimate: number;
}

function chunkMarkdown(markdown: string, maxChars = 1400): ChunkInput[] {
  const lines = markdown.split("\n");
  const chunks: ChunkInput[] = [];
  let currentHeading = "Overview";
  let buffer: string[] = [];

  const push = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    chunks.push({
      chunkIndex: chunks.length,
      heading: currentHeading,
      content: trimmed,
      tokenEstimate: Math.ceil(trimmed.length / 4),
    });
  };

  const flush = () => {
    const text = buffer.join("\n").trim();
    buffer = [];
    if (!text) return;
    if (text.length <= maxChars) {
      push(text);
      return;
    }
    const paras = text.split(/\n{2,}/);
    let part = "";
    for (const p of paras) {
      if (part && part.length + p.length + 2 > maxChars) {
        push(part);
        part = p;
      } else {
        part = part ? `${part}\n\n${p}` : p;
      }
    }
    push(part);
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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function embedWithGemini(text: string, keys: string[]): Promise<number[] | null> {
  if (keys.length === 0) return null;
  const input = text.slice(0, 8000);

  for (let attempt = 0; attempt < 3; attempt++) {
    for (const key of keys) {
      for (const model of EMBEDDING_MODELS) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${encodeURIComponent(key)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                model: `models/${model}`,
                content: { parts: [{ text: input }] },
                taskType: "RETRIEVAL_DOCUMENT",
                ...(model === "gemini-embedding-001"
                  ? { outputDimensionality: EMBEDDING_DIM }
                  : {}),
              }),
              signal: AbortSignal.timeout(20_000),
            }
          );

          if (res.status === 429) break; // cool down this key, try the next one
          if (res.status === 401 || res.status === 403) break;
          if (!res.ok) continue; // 400/404 -> try the next model

          const data = (await res.json()) as { embedding?: { values?: number[] } };
          const values = data.embedding?.values;
          if (Array.isArray(values) && values.length >= EMBEDDING_DIM) {
            return values.slice(0, EMBEDDING_DIM);
          }
        } catch {
          // network/timeout: try the next model/key
        }
      }
    }
    await sleep(800 * (attempt + 1));
  }

  return null;
}

async function seed() {
  const url = process.env.ADMIN_DATABASE_URL || process.env.DATABASE_URL;
  if (!url || url.includes("ep-xyz") || url.includes("user:password")) {
    console.error("❌ Missing a valid ADMIN_DATABASE_URL or DATABASE_URL in .env.local");
    process.exit(1);
  }

  const sql = neon(url);
  const geminiKeys = parseKeyPool("GEMINI_API_KEY");
  if (geminiKeys.length === 0) {
    console.warn(
      "⚠️  No GEMINI_API_KEY found — chunks will be stored without embeddings. " +
        "Keyword search still works; add a key and run `npm run db:seed:force` to add vectors."
    );
  }

  // 1. Identity + branding (branding is only inserted when missing so admin edits survive).
  const identityPath = path.resolve(process.cwd(), "database/identity.json");
  const identityJson = JSON.parse(fs.readFileSync(identityPath, "utf-8")) as Record<string, unknown>;

  await sql`
    INSERT INTO settings (key, value)
    VALUES ('identity', ${JSON.stringify(identityJson)}::jsonb)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
  `;

  await sql`
    INSERT INTO settings (key, value)
    VALUES ('branding', ${JSON.stringify({ ...DEFAULT_BRANDING, greeting: DEFAULT_GREETING })}::jsonb)
    ON CONFLICT (key) DO NOTHING
  `;
  console.log("✅ Seeded settings (identity + branding).");

  // 2. All learning_data/*.md files.
  const dataDir = path.resolve(process.cwd(), "database/learning_data");
  const files = fs.readdirSync(dataDir).filter((f) => f.endsWith(".md")).sort();

  let totalChunks = 0;
  let skipped = 0;
  let embedded = 0;
  let failedEmbeddings = 0;

  for (const file of files) {
    const content = fs.readFileSync(path.join(dataDir, file), "utf-8");
    const hash = sha256(content);
    const firstHeading = /^#\s+(.+)$/m.exec(content)?.[1]?.trim() || file.replace(/\.md$/, "");
    const category = CATEGORY_MAP[file] || "general";

    const existing = await sql`
      SELECT id, content_hash FROM documents WHERE slug = ${file} LIMIT 1
    `;

    if (!FORCE && existing.length > 0 && existing[0].content_hash === hash) {
      const countRows = await sql`
        SELECT COUNT(*)::int AS count FROM chunks WHERE document_id = ${existing[0].id}
      `;
      if (Number(countRows[0]?.count || 0) > 0) {
        skipped++;
        console.log(`  ⏭️  ${file} unchanged — skipped`);
        continue;
      }
    }

    const docRows = await sql`
      INSERT INTO documents (slug, title, category, content, enabled, content_hash)
      VALUES (${file}, ${firstHeading}, ${category}, ${content}, true, ${hash})
      ON CONFLICT (slug) DO UPDATE
        SET title = EXCLUDED.title,
            category = EXCLUDED.category,
            content = EXCLUDED.content,
            content_hash = EXCLUDED.content_hash,
            updated_at = NOW()
      RETURNING id
    `;
    const docId = docRows[0].id as number;

    await sql`DELETE FROM chunks WHERE document_id = ${docId}`;

    const chunks = chunkMarkdown(content);

    for (let i = 0; i < chunks.length; i += EMBED_CONCURRENCY) {
      const batch = chunks.slice(i, i + EMBED_CONCURRENCY);
      const vectors = await Promise.all(
        batch.map((chunk) => embedWithGemini(`${chunk.heading}\n${chunk.content}`, geminiKeys))
      );

      for (let j = 0; j < batch.length; j++) {
        const chunk = batch[j];
        const vec = vectors[j];
        if (vec) embedded++;
        else if (geminiKeys.length > 0) failedEmbeddings++;

        const vecLiteral = vec ? `[${vec.join(",")}]` : null;
        await sql`
          INSERT INTO chunks (document_id, chunk_index, heading, content, token_estimate, embedding)
          VALUES (${docId}, ${chunk.chunkIndex}, ${chunk.heading}, ${chunk.content}, ${chunk.tokenEstimate}, ${vecLiteral}::vector)
          ON CONFLICT (document_id, chunk_index) DO UPDATE
            SET heading = EXCLUDED.heading,
                content = EXCLUDED.content,
                token_estimate = EXCLUDED.token_estimate,
                embedding = EXCLUDED.embedding
        `;
        totalChunks++;
      }
    }

    console.log(`  📄 ${file} [${category}] → ${chunks.length} chunks`);
  }

  // 3. Optional prune: remove database documents whose source file was deleted.
  if (PRUNE) {
    const removed = await sql`
      DELETE FROM documents
      WHERE NOT (slug = ANY(${files}::text[]))
      RETURNING slug
    `;
    if (removed.length > 0) {
      console.log(`🧹 Pruned ${removed.length} removed file(s): ${removed.map((r) => r.slug).join(", ")}`);
    }
  }

  console.log(
    `✅ Seed complete: ${files.length} files, ${totalChunks} chunks, ${embedded} embeddings` +
      `${failedEmbeddings > 0 ? `, ${failedEmbeddings} failed embeddings` : ""}` +
      `${skipped > 0 ? `, ${skipped} unchanged files skipped` : ""}.`
  );
  if (failedEmbeddings > 0) {
    console.warn("⚠️  Some embeddings failed. Run `npm run db:seed:force` again later.");
  }
}

seed().catch((err) => {
  console.error("❌ Seed failed:", err);
  process.exit(1);
});
