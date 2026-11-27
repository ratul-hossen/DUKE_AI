# প্রজেক্ট: Duke AI (নতুন করে, Mercy AI-এর আদলে)

আমি Duke of Edinburgh's Award প্রোগ্রামের জন্য একটি AI Assistant বানাতে চাই। এটা সম্পূর্ণ Mercy AI-এর মতো হবে: https://mercy-ai.vercel.app/

আগে Mercy AI-এর পুরো রিপোর্ট ও কোডবেস ভালো করে পড়ো। তারপর আমাকে একটা বিস্তারিত **Implementation Plan** দাও। আমি প্ল্যান দেখে approve করার আগে কোনো কোড লিখবে না। পুরো কাজ আমি ধাপে ধাপে বলব।

## রেফারেন্স ও ফোল্ডার
- নতুন প্রজেক্টের ফোল্ডার: `/home/ratul/DUKE_AI`
- পুরনো প্রজেক্ট (এখন কাজ করছে না): https://duke-ai-diu.vercel.app/
- পুরনো প্রজেক্টের local repo: `/home/ratul/duke-ai`
- পুরনো প্রজেক্ট থেকে শুধু একটা জিনিস নেবে: দুই পাশের sliding window (নিচে বিস্তারিত)। বাকি সবকিছু Mercy AI থেকে হবে।

## ১. Frontend (ধাপ ১: আগে এটা তৈরি করো)
- Frontend Mercy AI-এর হুবহু কপি হবে: layout, animation, search bar, eagle/logo-এর animation, sliding window, spacing, color, সব একই।
- শুধু Mercy-র ছোট ঈগল লোগোর জায়গায় **Duke of Edinburgh's Award-এর লোগো** বসবে। Mercy-র branding-এর বাকি অংশ Duke-এর জন্য উপযুক্তভাবে বদলাবে।
- Mercy-তে নেই এমন কোনো extra feature যোগ করা যাবে না।

## ২. Chat History: বাম পাশের Sliding Sidebar
- বাম পাশে chat history-র sliding sidebar থাকবে, Mercy-তে যেমন আছে ঠিক তেমন।
- History শুধু browser-এ temporary থাকবে (session-level)। **Neon DB-তে বা অন্য কোথাও কিছুই save হবে না।**
- ফলে Duke AI ইউজারের আগের কোনো chat মনে রাখতে পারবে না।

## ৩. Web Search: ডান পাশের Sliding Window
- ওয়েব সার্চ হলে ডান পাশে একটা সুন্দর animated slide window তৈরি হবে। এটা পুরনো Duke AI repo-র (`/home/ratul/duke-ai`) window-টার মতো হুবহু হবে।
- Web search-এর জন্য **Tavily API** ব্যবহার হবে (একাধিক key, rotation সহ)।

## ৪. Admin Panel
- Mercy-র admin panel যেভাবে আছে, Duke AI-তেও ঠিক সেভাবেই হবে।
- আমার কাছে Duke Program-এর যে dataset আছে সেটা Mercy-র admin panel-এর structure অনুযায়ী সাজাতে হবে:
  - একটি **Identity** সেকশন, যা Duke Program-এর পরিচয় ও identity নির্দেশ করবে।
  - dataset-এর অন্যান্য অংশ অনুযায়ী আরও অনেকগুলো সেকশন থাকবে।
  - প্রতিটি সেকশন পরে admin panel থেকে সহজে update করা যাবে।

## ৫. Architecture ও Hosting
- Hosting হবে **Vercel**-এ, সম্পূর্ণ **serverless**। কোনো আলাদা server ব্যবহার করব না।
- Database হবে **Neon**। এটা শুধু একবার dataset দিয়ে তৈরি হবে এবং এরপর **read-only** থাকবে। ইউজার যত চ্যাটই করুক, DB-তে কোনো নতুন data লেখা হবে না। এতে শুধু API usage খরচ হবে, DB ভরে গিয়ে AI বন্ধ হয়ে যাওয়ার সমস্যা হবে না।
- ইউজারের কোনো তথ্য collect বা store করা হবে না।

## ৬. API Key Rotation ও Fallback System
কতগুলো key ব্যবহার করব তার কোনো সীমা থাকবে না। Environment variable-এ যত খুশি key যোগ করা যাবে:
- **Gemini:** `GEMINI_API_KEY_1`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`, …
- **Groq:** `GROQ_API_KEY_1`, `GROQ_API_KEY_2`, `GROQ_API_KEY_3`, …
- **Tavily:** `TAVILY_API_KEY_1`, `TAVILY_API_KEY_2`, `TAVILY_API_KEY_3`, …

### Fallback Order (Gemini-কে বেশি priority)
প্যাটার্ন: **Gemini, Gemini, Groq** এভাবে চক্রাকারে চলবে।
1. Gemini key 1
2. Gemini key 2
3. Groq key 1
4. Gemini key 3
5. Gemini key 4
6. Groq key 2
… এভাবে চলতে থাকবে। কোনো key fail করলে (rate limit, quota, error) স্বয়ংক্রিয়ভাবে পরেরটায় যাবে।

### Groq Models
আগে যাচাই করবে যে model-টি আসলেই **free tier-এ available** এবং Groq API সেটা provide করে কি না। এরপর ব্যবহার করবে:
- OpenAI gpt-oss **120B** ও **20B**
- Llama-র **ছোট ও বড় যে model-গুলো** free-তে আছে
- Llama **70B** এখন ফ্রি নেই, তাই এটা ব্যবহার করবে না

## ৭. ভাষা
আমার সাথে **বিশুদ্ধ বাংলায়** কথা বলবে, Banglish নয়। English টার্মগুলো English-এই থাকবে। But the DUKE_AI will be fully English Based. User can input in any language but DUKE_Ai will always Prefare to replay in English untill User command to replay in different language.

## এখন তোমার কাজ
১. Mercy AI-এর রিপোর্ট ও কোডবেস পড়ো।
২. পুরনো Duke AI repo-র right sliding window-টা দেখো।
৩. তারপর একটা পূর্ণাঙ্গ **Implementation Plan** দাও, যেখানে থাকবে:
   - folder structure
   - tech stack
   - frontend কীভাবে Mercy থেকে clone হবে
   - admin panel ও dataset-এর sections
   - Neon DB schema (read-only)
   - API rotation ও fallback logic
   - Vercel serverless architecture , google voice system.
   - কাজের ধাপগুলো (phases)
৪. আমি approve করার পর ধাপ ১ (Frontend) দিয়ে শুরু করবে।