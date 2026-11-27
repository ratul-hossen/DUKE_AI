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

export function useSpeechInput(
  lang = "en-US",
  callbacks?: {
    onPiece?: (text: string) => void;
    onTurnEnd?: (text: string) => void;
  }
) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const [supported, setSupported] = useState(false);

  const recognition = useRef<any>(null);
  const activeMode = useRef<"dictate" | "conversation">("dictate");
  const turnBuffer = useRef("");
  const callbacksRef = useRef(callbacks);

  useEffect(() => {
    setSupported(
      typeof window !== "undefined" &&
        ("webkitSpeechRecognition" in window || "SpeechRecognition" in window)
    );
  }, []);

  useEffect(() => {
    callbacksRef.current = callbacks;
  }, [callbacks]);

  // Abort recognition when language changes
  useEffect(() => {
    return () => {
      try {
        recognition.current?.abort();
      } catch {}
    };
  }, [lang]);

  const start = useCallback(
    async (mode: "dictate" | "conversation" = "dictate") => {
      if (typeof window === "undefined") return;
      const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!Speech) {
        setError("Voice input is not supported in this browser. Try Chrome or Edge.");
        return;
      }

      // Stop any previous instance cleanly
      try {
        recognition.current?.abort();
      } catch {}

      // Prompt mic permission explicitly first so errors are clear & reliable
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
        } catch {
          setListening(false);
          setError("Microphone permission denied. Please allow mic access in your browser.");
          return;
        }
      }

      activeMode.current = mode;
      turnBuffer.current = "";
      setInterim("");
      setError("");

      const rec = new Speech();
      rec.continuous = mode === "dictate";
      rec.interimResults = true;
      rec.lang = lang;

      rec.onresult = (e: any) => {
        let interimText = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const transcript = e.results[i][0].transcript;
          if (e.results[i].isFinal) {
            if (activeMode.current === "dictate") {
              callbacksRef.current?.onPiece?.(transcript.trim());
            } else {
              turnBuffer.current += (turnBuffer.current ? " " : "") + transcript.trim();
            }
          } else {
            interimText += transcript;
          }
        }
        setInterim(interimText.trim());
      };

      rec.onerror = (e: any) => {
        const code = e?.error as string | undefined;
        setListening(false);
        setInterim("");
        if (code === "not-allowed" || code === "service-not-allowed") {
          setError("Microphone permission denied. Please allow mic access.");
        } else if (code === "no-speech") {
          if (activeMode.current === "conversation") {
            setError("Didn't catch anything. Tap Try again to speak.");
          }
        } else if (code === "audio-capture") {
          setError("No microphone found on this device.");
        } else if (code === "network") {
          setError("Speech recognition network error. Check your connection.");
        } else if (code && code !== "aborted") {
          setError(`Voice error: ${code}`);
        }
      };

      rec.onend = () => {
        setListening(false);
        setInterim("");
        const finalTranscript = turnBuffer.current.trim();
        turnBuffer.current = "";
        if (activeMode.current === "conversation" && finalTranscript) {
          callbacksRef.current?.onTurnEnd?.(finalTranscript);
        }
      };

      recognition.current = rec;
      try {
        rec.start();
        setListening(true);
      } catch {
        setListening(false);
        setError("Could not start microphone. Please try again.");
      }
    },
    [lang]
  );

  const stop = useCallback(() => {
    try {
      recognition.current?.stop();
    } catch {}
    setListening(false);
    setInterim("");
  }, []);

  const clearError = useCallback(() => setError(""), []);

  return { supported, listening, interim, error, clearError, start, stop };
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
