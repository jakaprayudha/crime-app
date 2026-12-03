import { PrismaClient } from "@prisma/client";
import { env } from "./env";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * URL database untuk runtime. Koneksi lewat pooler PgBouncer (mis. Neon "-pooler." di Vercel) wajib memakai
 * pgbouncer=true (tanpa prepared statement); di serverless cukup 1 koneksi per instans.
 */
/** Nama variabel URL database yang dikenali, berurutan. Integrasi Neon/Vercel Postgres bisa memakai nama selain DATABASE_URL. */
export const NAMA_URL_DATABASE = ["DATABASE_URL", "POSTGRES_PRISMA_URL", "POSTGRES_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING"] as const;
export const sumberUrlDatabase = () => NAMA_URL_DATABASE.find((n) => env(n));

export function urlDatabase(url = sumberUrlDatabase() && env(sumberUrlDatabase()!)): string | undefined {
  if (!url || !/-pooler\./.test(url)) return url;
  const u = new URL(url);
  if (!u.searchParams.has("pgbouncer")) u.searchParams.set("pgbouncer", "true");
  if (!u.searchParams.has("connection_limit")) u.searchParams.set("connection_limit", process.env.VERCEL ? "1" : "5");
  return u.toString();
}

export const db = globalForPrisma.prisma ?? new PrismaClient({ datasourceUrl: urlDatabase() });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
