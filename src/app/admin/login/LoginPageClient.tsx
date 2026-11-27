"use client";

import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import { Suspense, useState } from "react";

function LoginContent({
  devLoginEnabled,
  googleEnabled,
  passwordRequired,
  adminCount,
}: {
  devLoginEnabled: boolean;
  googleEnabled: boolean;
  passwordRequired: boolean;
  adminCount: number;
}) {
  const params = useSearchParams();
  const error = params.get("error");
  const callbackUrl = params.get("callbackUrl") ?? "/admin";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLoading(true);
    try {
      const res = await signIn("admin-email", {
        email: email.trim(),
        password,
        callbackUrl,
        redirect: false,
      });
      if (res?.error) {
        setFormError(
          passwordRequired
            ? "Access denied. Check your admin email and password."
            : "Access denied. This email is not in DUKE_ADMIN_1..5."
        );
      } else if (res?.url) {
        window.location.href = res.url;
      }
    } finally {
      setLoading(false);
    }
  };

  const handleMockLogin = async () => {
    setLoading(true);
    await signIn("mock-admin", { callbackUrl });
    setLoading(false);
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4">
      <div className="w-full max-w-[400px] rounded-2xl border border-line bg-surface p-8 shadow-2xl">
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

        {(error || formError) && (
          <div className="mb-5 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">
            {formError ||
              (error === "AccessDenied"
                ? "Access denied. Your account is not on the admin list."
                : "Sign-in failed. Please try again.")}
          </div>
        )}

        {adminCount === 0 && !devLoginEnabled && (
          <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[12px] leading-relaxed text-amber-500">
            No admin emails configured. Set <code>DUKE_ADMIN_1</code> (and optionally{" "}
            <code>DUKE_ADMIN_2</code>) in Vercel Environment Variables.
          </div>
        )}

        <div className="space-y-4">
          {/* Simple Email Verification Login (works with just DUKE_ADMIN_1..2) */}
          <form onSubmit={handleEmailLogin} className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Admin Email</label>
              <input
                type="email"
                required
                placeholder="you@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[13.5px] text-ink placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            {passwordRequired && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">Admin Password</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[13.5px] text-ink placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading || adminCount === 0}
              className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-3 text-[13.5px] font-semibold text-on-accent shadow-sm transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
            >
              {loading ? "Verifying..." : "Verify & Continue"}
            </button>
          </form>

          {googleEnabled && (
            <>
              <div className="relative my-2 flex items-center justify-center">
                <span className="h-px w-full bg-line" />
                <span className="absolute bg-surface px-3 text-[11px] font-medium text-muted">OR</span>
              </div>
              <button
                type="button"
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
            </>
          )}

          {devLoginEnabled && (
            <>
              <div className="relative my-2 flex items-center justify-center">
                <span className="h-px w-full bg-line" />
                <span className="absolute bg-surface px-3 text-[11px] font-medium text-muted">OR</span>
              </div>
              <button
                onClick={handleMockLogin}
                disabled={loading}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-surface-2 px-4 py-3 text-[13.5px] font-medium text-ink transition hover:bg-hover active:scale-[0.98] disabled:opacity-50"
              >
                {loading ? "Signing in..." : "Local preview login"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function LoginPageClient(props: {
  devLoginEnabled: boolean;
  googleEnabled: boolean;
  passwordRequired: boolean;
  adminCount: number;
}) {
  return (
    <Suspense>
      <LoginContent {...props} />
    </Suspense>
  );
}
