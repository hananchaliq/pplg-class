import { NextRequest, NextResponse } from "next/server";
import { getPublicAppData } from "@/lib/db";
import { decodeDeepText } from "@/lib/domain-logic";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const forceFresh = req.nextUrl.searchParams.has("_t");
  const data = await getPublicAppData(
    forceFresh ? { bypassMemoryCache: true, rebuildFromCollections: false } : false
  );
  return NextResponse.json(decodeDeepText(data), {
    headers: {
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
