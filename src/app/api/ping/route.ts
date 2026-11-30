import { NextResponse } from "next/server";

// Static ping — no Edge runtime, fully cached, 0 Vercel CPU
export const runtime = "nodejs";
export const dynamic = "force-static";

export async function GET() {
  return NextResponse.json(
    { status: "ok", message: "✅ Le site est accessible." },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        "Content-Type": "application/json",
      },
    }
  );
}
