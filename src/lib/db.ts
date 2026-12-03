import { PrismaClient } from "@prisma/client";
import { env } from "./env";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * URL database untuk runtime. Koneksi lewat pooler PgBouncer (mis. Neon "-pooler." di Vercel) wajib memakai
 * pgbouncer=true (tanpa prepared statement); di serverless cukup 1 koneksi per instans.
 */
export function urlDatabase(url = env("DATABASE_URL")): string | undefined {
  if (!url || !/-pooler\./.test(url)) return url;
  const u = new URL(url);
  if (!u.searchParams.has("pgbouncer")) u.searchParams.set("pgbouncer", "true");
  if (!u.searchParams.has("connection_limit")) u.searchParams.set("connection_limit", process.env.VERCEL ? "1" : "5");
  return u.toString();
}

export const db = globalForPrisma.prisma ?? new PrismaClient({ datasourceUrl: urlDatabase() });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
