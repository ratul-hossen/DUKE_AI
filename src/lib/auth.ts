import crypto from "node:crypto";
import NextAuth from "next-auth";
import type { Session } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import type { Provider } from "next-auth/providers";

/** Email used by the local-only one-click preview login. */
export const MOCK_ADMIN_EMAIL = "admin-dev@local";

function isRealValue(value: string | undefined): value is string {
  if (!value?.trim()) return false;
  const lower = value.toLowerCase();
  return !["your_", "placeholder", "example", "xxx", "replace_with"].some((marker) =>
    lower.includes(marker)
  );
}

/** Google OAuth is only registered when real credentials exist. */
export function isGoogleAuthConfigured(): boolean {
  return isRealValue(process.env.AUTH_GOOGLE_ID) && isRealValue(process.env.AUTH_GOOGLE_SECRET);
}

/** Optional passcode for simple email+password login without Google Cloud OAuth. */
export function isAdminPasswordConfigured(): boolean {
  return isRealValue(process.env.ADMIN_PASSWORD);
}

/**
 * Local development preview login.
 * Deliberately impossible in a production build, so deploying to Vercel can
 * never expose a password-less local preview button.
 */
export function isDevLoginEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.DUKE_DEV_LOGIN === "1";
}

/** Read up to 5 admin emails from env, normalised to lowercase. */
export function getAdminEmails(): string[] {
  const emails: string[] = [];
  for (let i = 1; i <= 5; i++) {
    const v = process.env[`DUKE_ADMIN_${i}`];
    if (v?.trim() && !["admin1@example.com", "admin2@example.com", "you@gmail.com"].includes(v.trim().toLowerCase())) {
      emails.push(v.trim().toLowerCase());
    }
  }
  if (emails.length === 0 && process.env.NODE_ENV === "production") {
    console.warn(
      "[Duke AI] ⚠️  No admin emails configured. Set DUKE_ADMIN_1 … DUKE_ADMIN_5. Nobody can log in to /admin."
    );
  }
  return emails;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return getAdminEmails().includes(email.trim().toLowerCase());
}

/** True when the current session may access the admin area. */
export function isAdminSession(session: Session | null | undefined): session is Session {
  const email = session?.user?.email;
  if (!email) return false;
  if (isDevLoginEnabled() && email === MOCK_ADMIN_EMAIL) return true;
  return isAdminEmail(email);
}

/**
 * Guarantee NextAuth never crashes with MissingSecret on Vercel if AUTH_SECRET
 * wasn't manually set — derives a deterministic secret from env vars if needed.
 */
function resolveAuthSecret(): string {
  if (isRealValue(process.env.AUTH_SECRET)) return process.env.AUTH_SECRET;
  if (isRealValue(process.env.NEXTAUTH_SECRET)) return process.env.NEXTAUTH_SECRET;
  const seed =
    process.env.DATABASE_URL ||
    process.env.ADMIN_DATABASE_URL ||
    process.env.DUKE_ADMIN_1 ||
    "duke-ai-fallback-secret";
  return crypto.createHash("sha256").update(`duke-ai:${seed}`).digest("hex");
}

const providers: Provider[] = [];

if (isGoogleAuthConfigured()) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID!,
      clientSecret: process.env.AUTH_GOOGLE_SECRET!,
    })
  );
}

// Simple free email verification against DUKE_ADMIN_1..5 (with optional ADMIN_PASSWORD)
providers.push(
  Credentials({
    id: "admin-email",
    name: "Admin Email",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      const email = typeof credentials?.email === "string" ? credentials.email.trim().toLowerCase() : "";
      if (!isAdminEmail(email)) return null;

      if (isAdminPasswordConfigured()) {
        const pass = typeof credentials?.password === "string" ? credentials.password : "";
        if (pass !== process.env.ADMIN_PASSWORD) return null;
      }

      return {
        id: email,
        name: email.split("@")[0],
        email,
      };
    },
  })
);

if (isDevLoginEnabled()) {
  providers.push(
    Credentials({
      id: "mock-admin",
      name: "Local Admin Preview",
      credentials: {},
      async authorize() {
        if (!isDevLoginEnabled()) return null;
        return {
          id: "admin-dev",
          name: "Local Admin",
          email: MOCK_ADMIN_EMAIL,
          image: "/icons/icon-128.png",
        };
      },
    })
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: resolveAuthSecret(),
  providers,
  pages: {
    signIn: "/admin/login",
    error: "/admin/login",
  },
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "mock-admin") return isDevLoginEnabled();
      return isAdminEmail(user.email);
    },
  },
});
