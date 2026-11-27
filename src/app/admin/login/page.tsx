"use client";

import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import { Suspense, useState } from "react";

function LoginContent() {
  const params = useSearchParams();
  const error = params.get("error");
  const callbackUrl = params.get("callbackUrl") ?? "/admin";
  const [loading, setLoading] = useState(false);

  const handleMockLogin = async () => {
    setLoading(true);
    await signIn("mock-admin", { callbackUrl });
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4">
      {/* Card */}
      <div
        className="w-full max-w-[400px] rounded-2xl border border-line bg-surface p-8 shadow-2xl"
        style={{ background: "var(--surface)" }}
      >
        {/* Logo + branding */}
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <div
            className="flex size-16 items-center justify-center rounded-2xl"
            style={{ background: "color-mix(in oklab, var(--accent) 14%, transparent)" }}
          >
            <Image
              src="/icons/icon-96.png"
              alt="Duke AI"
              width={48}
              height={48}
              className="rounded-xl object-cover"
            />
          </div>
          <div>
            <div className="font-display text-xl font-semibold text-ink">Duke AI Admin</div>
            <div className="mt-0.5 text-[13px] text-muted">
              Restricted access — authorised staff only
            </div>
          </div>
        </div>

        {/* Error banner */}
        {error && (
          <div className="mb-5 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">
            {error === "AccessDenied"
              ? "Access denied. Your Google account is not on the admin list."
              : "Sign-in failed. Please try again."}
          </div>
        )}

        {/* 1. Quick One-Click Dev Preview */}
        <div className="space-y-3">
          <button
            onClick={handleMockLogin}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-accent px-4 py-3 text-[13.5px] font-semibold text-on-accent shadow-sm transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>
            </svg>
            {loading ? "Signing in..." : "Quick Access (Admin Preview)"}
          </button>

          <div className="relative my-3 flex items-center justify-center">
            <span className="h-px w-full bg-line" />
            <span className="absolute bg-surface px-3 text-[11px] font-medium text-muted">OR</span>
          </div>

          {/* 2. Official Google OAuth */}
          <button
            onClick={() => signIn("google", { callbackUrl })}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3 text-[13.5px] font-medium text-ink transition hover:bg-hover active:scale-[0.98]"
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615Z" fill="#4285F4"/>
              <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.909-2.259c-.806.54-1.837.86-3.047.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18Z" fill="#34A853"/>
              <path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332Z" fill="#FBBC05"/>
              <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58Z" fill="#EA4335"/>
            </svg>
            Continue with Google
          </button>
        </div>

        <p className="mt-5 text-center text-[11.5px] leading-relaxed text-muted">
          Development mode: You can enter immediately with Quick Access without setting up Google Cloud API.
        </p>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense>
      <LoginContent />
    </Suspense>
  );
}
