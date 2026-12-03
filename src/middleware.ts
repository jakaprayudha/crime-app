import { NextResponse, type NextRequest } from "next/server";

// Pemeriksaan cepat: tanpa cookie sesi → ke /login. Validasi penuh dilakukan di server (lib/sesi.ts).
export function middleware(req: NextRequest) {
  if (!req.cookies.get("bp_sesi")) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|_next|favicon.ico|sw.js|api/integrasi/masuk|api/cron|api/kesehatan).*)"],
};
