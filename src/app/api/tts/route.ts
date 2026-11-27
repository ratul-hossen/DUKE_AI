import { NextResponse } from "next/server";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

export const runtime = "nodejs";

/**
 * Text-to-Speech endpoint using msedge-tts with a strict 10-second timeout.
 * Note: Microsoft Edge TTS uses an undocumented WebSocket endpoint that may be
 * rate-limited or blocked on Vercel serverless IPs; on any failure or timeout
 * this returns 503 so the client cleanly falls back to browser speechSynthesis.
 */
export async function POST(req: Request) {
  try {
    const { text, lang } = (await req.json()) as { text?: string; lang?: string };
    const clean = (text || "").trim().slice(0, 1200);
    if (!clean) {
      return NextResponse.json({ error: "Text is required" }, { status: 400 });
    }

    const voiceName = lang?.startsWith("bn") ? "bn-BD-NabanitaNeural" : "en-US-AriaNeural";

    const audioBuffer = await Promise.race<Buffer>([
      (async () => {
        const tts = new MsEdgeTTS();
        await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
        const { audioStream } = tts.toStream(clean);
        const chunks: Buffer[] = [];
        for await (const chunk of audioStream) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        return Buffer.concat(chunks);
      })(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("TTS timeout after 10s")), 10_000)
      ),
    ]);

    return new Response(new Uint8Array(audioBuffer), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Edge TTS unavailable; use browser speechSynthesis fallback" },
      { status: 503 }
    );
  }
}
