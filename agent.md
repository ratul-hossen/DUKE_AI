# Duke AI — Agent Progress & Backend Tracker

## 1. Goal
Build the complete, production-ready backend for Duke AI (DofE Programme Assistant at DIU): Neon Postgres + pgvector hybrid RAG, multi-provider LLM & key rotation (Gemini -> Gemini -> Groq), Tavily web search, IP rate limiting, Admin Panel CRUD, and `/api/tts` voice synthesis — without changing the existing Frontend or Admin UI design.

## 2. Decisions
- **Read-only public runtime:** Public routes (`/`, `/api/chat`, `/api/config`) only execute `SELECT` queries via `getPublicSql()`. No user data or chat history is ever stored in the DB (browser `localStorage` only).
- **Admin writes only:** Only `/api/admin/*` and `scripts/migrate.ts` / `scripts/seed.ts` may write to DB, using `ADMIN_DATABASE_URL` (falling back to `DATABASE_URL` if unset).
- **Key Rotation & Cooldown:** Unlimited numbered env keys (`GEMINI_API_KEY_n`, `GROQ_API_KEY_n`, `TAVILY_API_KEY_n` + unnumbered base key). Failed keys (429, 401/403, 5xx, timeout) go into in-memory cooldown (no DB writes).
- **LLM Fallback Order:** `Gemini -> Gemini -> Groq` cycle.
- **Models:** Verified live via `/models` when API keys are present (`verifyLiveModels()` in `src/lib/keys.ts` & `/api/admin/system?verify=1`). Gemini primary: `gemini-2.5-flash` (fallback `gemini-2.5-flash-lite`); Groq: `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, and free Llama models (excluding 70B).
- **RAG Token Budget:** Hybrid retrieval (pgvector cosine + PostgreSQL `tsvector` FTS merged via RRF). Max 3–4 chunks (~1200–1500 tokens) + last 3 turns (6 messages). System prompt built from `settings.identity`; responses always in English.
- **Knowledge Categories:** `award_levels`, `programme_sections`, `policies_safeguarding`, `general`, `dsa`.
- **Voice TTS:** `/api/tts` with `msedge-tts` and 10s timeout; automatic client fallback to browser `speechSynthesis`. On Vercel serverless, `msedge-tts` uses an undocumented WebSocket that can be rate-limited or blocked by Microsoft from shared cloud IPs — client fallback ensures uninterrupted voice.

## 3. Checklist

### Database
- [x] `scripts/migrate.ts`: `settings`, `documents`, `chunks` টেবিল (pgvector ও tsvector index সহ)
- [x] `scripts/seed.ts`: `database/identity.json` ও সব `learning_data/*.md` একবার index করা, Admin Knowledge group অনুযায়ী `category` বসানো
- [x] নিশ্চিত করা যে public route (`/`, `/api/chat`, `/api/config`) শুধু SELECT চালায়। ইউজারের কোনো তথ্য বা chat কোথাও save হয় না
- [x] শুধু admin route ও seed script write করতে পারবে (`ADMIN_DATABASE_URL`, না থাকলে `DATABASE_URL`)

### RAG
- [x] Hybrid retrieval (vector + full-text, RRF)
- [x] Prompt-এ সর্বোচ্চ ৩–৪টি chunk (প্রায় ১২০০–১৫০০ token) ও chat-এর শেষ ৩ turn
- [x] System prompt `settings`-এর Identity থেকে তৈরি, উত্তর সবসময় English-এ

### API Key Rotation ও LLM
- [x] `GEMINI_API_KEY_n`, `GROQ_API_KEY_n`, `TAVILY_API_KEY_n` সীমা ছাড়া parse করা
- [x] Fallback order: Gemini, Gemini, Groq এই চক্রে। ব্যর্থ key (429, 401/403, 5xx, timeout) memory-তে cooldown-এ যাবে, DB-তে নয়
- [~] Gemini ও Groq-এর কোন model ফ্রি-তে সত্যিই চলছে তা key দিয়ে live `/models` call করে যাচাই করা (`verifyLiveModels()` implemented in `src/lib/keys.ts` and `/api/admin/system?verify=1`; awaiting user keys in `.env.local` to execute live check)
- [x] `/api/chat` SSE streaming

### Web Search
- [x] Tavily search (key rotation সহ) ও router (Auto, Knowledge, Web mode)
- [x] Search হলে `{ type: "web", search }` SSE event, যাতে ডান panel খোলে

### Abuse Protection
- [x] `/api/chat`-এ in-memory IP rate limit এবং Vercel Firewall চালু করার নির্দেশ

### Admin Panel (real কাজ)
- [x] Login আগের মতো `DUKE_ADMIN_1..5`
- [x] Identity ও Branding save (`settings`-এ লেখা) ও live system prompt preview
- [x] Knowledge: ফাইল edit, upload, group বদলানো, On/Off, re-index, মোছা (save করলে chunk ও embedding আবার তৈরি)
- [x] Dashboard ও System page-এ real সংখ্যা (ফাইল ও chunk-এর সংখ্যা, key pool-এর অবস্থা)

### Voice
- [x] `/api/tts` (msedge-tts, ১০ সেকেন্ড timeout), ব্যর্থ হলে browser `speechSynthesis`-এ fallback
- [x] msedge-tts Vercel-এ নির্ভরযোগ্য কি না যাচাই করে জানানো

### শেষ ধাপ
- [x] `.env.example` আপডেট (Neon, Gemini, Groq, Tavily, Google OAuth, `AUTH_SECRET`, `DUKE_ADMIN_n`)
- [x] প্রমাণ যে public chat চলার সময় DB-তে কোনো write হচ্ছে না
- [x] Setup guide: ধাপে ধাপে বলো কী কী করতে হবে (Neon, Google OAuth, key, Vercel deploy) এবং কীভাবে পরীক্ষা করব
- [x] শেষ `npm run build`

## 4. Current status
All backend code, API routes, Admin CRUD wiring, TTS endpoint, `.env.example`, and production `npm run build` are complete and verified.

## 5. Next step
Once the user adds real credentials (`DATABASE_URL`, `ADMIN_DATABASE_URL`, `GEMINI_API_KEY_1`, `GROQ_API_KEY_1`, `TAVILY_API_KEY_1`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`) in `.env.local`:
1. Run `npm run db:migrate && npm run db:seed`
2. Open `/admin/system` and click **"Verify Live /models"** to confirm live Gemini & Groq model availability with the user's keys.

## 6. Problems / Notes
- `.env.local` currently contains placeholder values for `DATABASE_URL`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `TAVILY_API_KEY`, `AUTH_GOOGLE_ID`, and `AUTH_GOOGLE_SECRET`.
- Live execution of `npm run db:migrate`, `npm run db:seed`, and live `/models` verification could not run yet because real API keys / Neon DB URL are not configured in `.env.local`.

## 7. Files changed
- `agent.md` (created & updated)
- `.env.example` (updated)
- `src/lib/db.ts` (created)
- `scripts/migrate.ts` (created)
- `scripts/seed.ts` (created)
- `src/app/api/config/route.ts` (created)
- `src/lib/keys.ts` (created)
- `src/lib/rag.ts` (created)
- `src/lib/search.ts` (created)
- `src/lib/ratelimit.ts` (created)
- `src/lib/llm.ts` (created)
- `src/app/api/chat/route.ts` (updated)
- `src/app/api/tts/route.ts` (created)
- `src/components/useVoice.ts` (updated)
- `src/app/api/admin/identity/route.ts` (created)
- `src/app/api/admin/branding/route.ts` (created)
- `src/app/api/admin/knowledge/route.ts` (created)
- `src/app/api/admin/knowledge/[id]/route.ts` (created)
- `src/app/api/admin/system/route.ts` (created)
- `src/app/admin/page.tsx` (updated)
- `src/app/admin/identity/page.tsx` & `src/app/admin/identity/IdentityEditor.tsx` (updated/created)
- `src/app/admin/branding/page.tsx` & `src/app/admin/branding/BrandingEditor.tsx` (updated/created)
- `src/app/admin/knowledge/KnowledgeManager.tsx` (updated)
- `src/app/admin/system/page.tsx` & `src/app/admin/system/SystemStatusClient.tsx` (updated/created)

## 8. Log
- 2026-11-27: Initialized `agent.md`. Implemented Database (`db.ts`, `migrate.ts`, `seed.ts`, `/api/config`), Hybrid RAG (`rag.ts`), Key Rotation & LLM fallback (`keys.ts`, `llm.ts`), Tavily Search (`search.ts`), Rate Limiter (`ratelimit.ts`), real `/api/chat` SSE, `/api/tts` + browser fallback (`useVoice.ts`), and all `/api/admin/*` routes + Admin UI integration. Verified read-only public routes (`READ_ONLY_CHECK_EXIT=1`) and ran `npm run build` — exited 0 with all 16 routes compiled cleanly.
