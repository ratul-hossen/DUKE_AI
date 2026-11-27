"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export class SentenceBuffer {
  private buf = "";
  private carry = "";
  constructor(private emit: (s: string) => void) {}

  push(token: string) {
    this.buf += token;
    for (;;) {
      const m = /[.!?।](?=\s)|\n/.exec(this.buf);
      let end = m ? m.index + 1 : -1;
      if (end < 0 && this.buf.length > 140) {
        const comma = Math.max(this.buf.lastIndexOf(", "), this.buf.lastIndexOf("; "));
        if (comma > 30) end = comma + 1;
      }
      if (end < 0) break;
      const piece = this.carry + this.buf.slice(0, end);
      this.buf = this.buf.slice(end);
      this.carry = "";
      if (piece.trim().length > 1) this.emit(piece.trim());
    }
  }

  flush() {
    const rest = this.carry + this.buf;
    if (rest.trim()) this.emit(rest.trim());
    this.buf = this.carry = "";
  }
}

export function useSpeechInput(lang = "en-US", onFinal?: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [supported, setSupported] = useState(false);
  const recognition = useRef<any>(null);
  const finalText = useRef("");
  const onFinalRef = useRef(onFinal);

  useEffect(() => {
    setSupported(
      typeof window !== "undefined" &&
        ("webkitSpeechRecognition" in window || "SpeechRecognition" in window)
    );
  }, []);

  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  useEffect(() => {
    if (!supported) return;
    const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec = new Speech();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = lang;

    rec.onresult = (e: any) => {
      let interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const transcript = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText.current += transcript;
        else interimText += transcript;
      }
      setInterim(interimText);
    };

    rec.onerror = () => setListening(false);
    rec.onend = () => {
      setListening(false);
      setInterim("");
      const text = finalText.current.trim();
      finalText.current = "";
      if (text) onFinalRef.current?.(text);
    };
    recognition.current = rec;

    return () => {
      try {
        rec.abort();
      } catch {}
    };
  }, [supported, lang]);

  const start = useCallback(() => {
    if (!recognition.current) return;
    try {
      finalText.current = "";
      setInterim("");
      recognition.current.start();
      setListening(true);
    } catch {}
  }, []);

  const stop = useCallback(() => {
    if (!recognition.current) return;
    try {
      recognition.current.stop();
      setListening(false);
    } catch {}
  }, []);

  return { supported, listening, interim, start, stop };
}

export function useSpeechOutput() {
  const [speaking, setSpeaking] = useState(false);
  const queue = useRef<string[]>([]);
  const playing = useRef(false);
  const currentAudio = useRef<HTMLAudioElement | null>(null);
  const cancelledRef = useRef(false);

  const speakWithBrowser = useCallback((text: string, onDone: () => void) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      onDone();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = /[\u0980-\u09FF]/.test(text) ? "bn-BD" : "en-US";
    utterance.onend = onDone;
    utterance.onerror = onDone;
    window.speechSynthesis.speak(utterance);
  }, []);

  const speakNext = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (cancelledRef.current || queue.current.length === 0) {
      playing.current = false;
      setSpeaking(false);
      return;
    }

    playing.current = true;
    setSpeaking(true);
    const text = queue.current.shift()!;
    const lang = /[\u0980-\u09FF]/.test(text) ? "bn-BD" : "en-US";

    // Try /api/tts (msedge-tts, 10s timeout) first, fallback to browser speechSynthesis
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang }),
        signal: AbortSignal.timeout(10_500),
      });

      if (!res.ok || cancelledRef.current) {
        throw new Error("Edge TTS unavailable");
      }

      const blob = await res.blob();
      if (cancelledRef.current) return;

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      currentAudio.current = audio;

      const finish = () => {
        URL.revokeObjectURL(url);
        currentAudio.current = null;
        void speakNext();
      };

      audio.onended = finish;
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        currentAudio.current = null;
        speakWithBrowser(text, () => void speakNext());
      };

      await audio.play();
    } catch {
      if (cancelledRef.current) {
        playing.current = false;
        setSpeaking(false);
        return;
      }
      speakWithBrowser(text, () => void speakNext());
    }
  }, [speakWithBrowser]);

  const enqueue = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      cancelledRef.current = false;
      queue.current.push(text);
      if (!playing.current) void speakNext();
    },
    [speakNext]
  );

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    queue.current = [];
    if (currentAudio.current) {
      currentAudio.current.pause();
      currentAudio.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    playing.current = false;
    setSpeaking(false);
  }, []);

  const unlock = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
  }, []);

  return { speaking, enqueue, cancel, unlock };
}
