import { config } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { DEFAULT_BRANDING, DEFAULT_GREETING } from "../src/lib/settings";

config({ path: path.resolve(process.cwd(), ".env.local") });

/**
 * Exact mapping of the 21 learning_data/*.md files to the 5 Admin Knowledge groups:
 * - award_levels
 * - programme_sections
 * - policies_safeguarding
 * - general
 * - dsa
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

function getGeminiKeys(): string[] {
  const keys: string[] = [];
  if (process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.includes("your_")) {
    keys.push(process.env.GEMINI_API_KEY.trim());
  }
  for (let i = 1; i <= 50; i++) {
    const v = process.env[`GEMINI_API_KEY_${i}`];
    if (v?.trim() && !v.includes("your_")) keys.push(v.trim());
  }
  return Array.from(new Set(keys));
}

async function embedWithGemini(text: string, keys: string[]): Promise<number[] | null> {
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
        }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as { embedding?: { values?: number[] } };
      if (Array.isArray(data.embedding?.values)) {
        return data.embedding.values;
      }
    } catch {
      // try next key
    }
  }
  return null;
}

async function seed() {
  const url = process.env.ADMIN_DATABASE_URL || process.env.DATABASE_URL;
  if (!url || url.includes("ep-xyz") || url.includes("user:password")) {
    console.error("❌ Missing valid ADMIN_DATABASE_URL or DATABASE_URL in .env.local");
    process.exit(1);
  }

  const sql = neon(url);
  const geminiKeys = getGeminiKeys();
  if (geminiKeys.length === 0) {
    console.warn("⚠️  No GEMINI_API_KEY found — seeding documents & chunks with NULL embeddings (FTS will still work; run re-index later once key is added).");
  }

  // 1. Seed identity.json and branding into settings
  const identityPath = path.resolve(process.cwd(), "database/identity.json");
  const identityRaw = fs.readFileSync(identityPath, "utf-8");
  const identityJson = JSON.parse(identityRaw);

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

  // 2. Seed all learning_data/*.md
  const dataDir = path.resolve(process.cwd(), "database/learning_data");
  const files = fs.readdirSync(dataDir).filter((f) => f.endsWith(".md")).sort();

  let totalChunks = 0;
  for (const file of files) {
    const content = fs.readFileSync(path.join(dataDir, file), "utf-8");
    const firstHeading = /^#\s+(.+)$/m.exec(content)?.[1]?.trim() || file.replace(/\.md$/, "");
    const category = CATEGORY_MAP[file] || "general";

    const docRows = await sql`
      INSERT INTO documents (slug, title, category, content, enabled)
      VALUES (${file}, ${firstHeading}, ${category}, ${content}, true)
      ON CONFLICT (slug) DO UPDATE
        SET title = EXCLUDED.title,
            category = EXCLUDED.category,
            content = EXCLUDED.content,
            updated_at = NOW()
      RETURNING id
    `;
    const docId = docRows[0].id as number;

    // Clear old chunks and re-insert
    await sql`DELETE FROM chunks WHERE document_id = ${docId}`;

    const chunks = chunkMarkdown(content);
    for (const chunk of chunks) {
      const vec = geminiKeys.length > 0 ? await embedWithGemini(`${chunk.heading}\n${chunk.content}`, geminiKeys) : null;
      const vecLiteral = vec ? `[${vec.join(",")}]` : null;

      await sql`
        INSERT INTO chunks (document_id, chunk_index, heading, content, token_estimate, embedding)
        VALUES (${docId}, ${chunk.chunkIndex}, ${chunk.heading}, ${chunk.content}, ${chunk.tokenEstimate}, ${vecLiteral}::vector)
      `;
      totalChunks++;
    }
    console.log(`  📄 ${file} [${category}] -> ${chunks.length} chunks`);
  }

  console.log(`✅ Seeded ${files.length} documents and ${totalChunks} chunks.`);
}

seed().catch((err) => {
  console.error("❌ Seed failed:", err);
  process.exit(1);
});
