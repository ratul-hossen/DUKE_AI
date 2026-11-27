import { NextResponse } from "next/server";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_TTS_CHARS = 1200;
const TTS_TIMEOUT_MS = 10_000;

/**
 * Text-to-Speech endpoint using msedge-tts.
 *
 * Microsoft's Edge Read Aloud WebSocket is undocumented and can be blocked or
 * rate-limited from shared cloud IPs. On any failure this returns 503 and the
 * client falls back to the browser's speechSynthesis.
 */
export async function POST(req: Request) {
  let clean = "";
  let lang = "en-US";

  try {
    const body = (await req.json()) as { text?: string; lang?: string };
    clean = (body.text || "").trim().slice(0, MAX_TTS_CHARS);
    lang = typeof body.lang === "string" ? body.lang : "en-US";
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!clean) {
    return NextResponse.json({ error: "Text is required" }, { status: 400 });
  }

  const voiceName = lang.startsWith("bn") ? "bn-BD-NabanitaNeural" : "en-US-AriaNeural";
  const tts = new MsEdgeTTS();
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(clean);

    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        try {
          tts.close();
        } catch {
          // ignore
        }
        reject(new Error("TTS timeout"));
      }, TTS_TIMEOUT_MS);
    });

    const collect = (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of audioStream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    })();

    const audioBuffer = await Promise.race([collect, timeout]);
    if (audioBuffer.length === 0) throw new Error("Empty audio");

    return new Response(new Uint8Array(audioBuffer), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audioBuffer.length),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Edge TTS unavailable; use the browser speechSynthesis fallback" },
      { status: 503 }
    );
  } finally {
    if (timer) clearTimeout(timer);
    try {
      tts.close();
    } catch {
      // ignore
    }
  }
}
