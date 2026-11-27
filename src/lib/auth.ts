import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";

/** Read up to 5 admin emails from env, normalised to lowercase. */
function getAdminEmails(): string[] {
  const emails: string[] = [];
  for (let i = 1; i <= 5; i++) {
    const v = process.env[`DUKE_ADMIN_${i}`];
    if (v?.trim()) emails.push(v.trim().toLowerCase());
  }
  if (emails.length === 0) {
    console.warn(
      "[Duke AI] ⚠️  No admin emails configured. Set DUKE_ADMIN_1 … DUKE_ADMIN_5 in .env.local. Nobody can log in to /admin."
    );
  }
  return emails;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    // 1. Google OAuth (Production / Local with real credentials)
    Google({
      clientId: process.env.AUTH_GOOGLE_ID || "mock-client-id",
      clientSecret: process.env.AUTH_GOOGLE_SECRET || "mock-client-secret",
    }),

    // 2. Dev Mock Admin (Instant testing without creating Google Cloud app)
    Credentials({
      id: "mock-admin",
      name: "Mock Admin",
      credentials: {},
      async authorize() {
        return {
          id: "admin-dev",
          name: "Ratul (Admin)",
          email: "ratul.112c@gmail.com",
          image: "/icons/icon-128.png",
        };
      },
    }),
  ],
  pages: {
    signIn: "/admin/login",
    error: "/admin/login",
  },
  callbacks: {
    async signIn({ user, account }) {
      // Allow instant access for mock dev login
      if (account?.provider === "mock-admin") return true;

      // Google OAuth: check admin whitelist
      const email = user.email?.toLowerCase() ?? "";
      const allowed = getAdminEmails();
      if (!allowed.includes(email)) return false;
      return true;
    },
    async session({ session }) {
      return session;
    },
  },
});
