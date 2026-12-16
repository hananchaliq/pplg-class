import { NextRequest, NextResponse } from "next/server";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  ALLOWED_SUBMISSION_MIME_TYPES,
  isMediaFilePubliclyApproved,
  readBinaryMediaFromFirestore,
} from "@/lib/media-store";

export const dynamic = "force-dynamic";

const SAFE_MEDIA_ID_RE = /^[a-zA-Z0-9_-]{6,80}$/;

/**
 * GET /api/media/[id]
 * Menyajikan file gambar WebP/JPEG/PNG terkompresi langsung dari koleksi Firestore `media_files`.
 * Item yang sudah disetujui disajikan dengan cache permanen (`immutable`) agar hemat kuota read Spark,
 * sedangkan item yang masih pending disajikan dengan `no-store` agar tidak tertahan di CDN bila ditolak.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!isFirebaseConfigured()) {
      return NextResponse.json(
        { ok: false, error: "Firebase Firestore belum dikonfigurasi." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { id } = await context.params;
    const cleanId = (id || "").trim();

    if (!SAFE_MEDIA_ID_RE.test(cleanId)) {
      return NextResponse.json(
        { ok: false, error: "ID berkas media tidak valid." },
        { status: 400 }
      );
    }

    const isPubliclyApproved = await isMediaFilePubliclyApproved(cleanId).catch(
      () => false
    );
    const etag = `"media-${cleanId}"`;
    const ifNoneMatch = req.headers.get("if-none-match");
    if (isPubliclyApproved && ifNoneMatch && ifNoneMatch.trim() === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": "public, max-age=31536000, immutable",
          "CDN-Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }

    const mediaFile = await readBinaryMediaFromFirestore(cleanId);
    if (!mediaFile) {
      return NextResponse.json(
        { ok: false, error: "Berkas gambar tidak ditemukan di Firestore." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const safeMime = ALLOWED_SUBMISSION_MIME_TYPES.has(
      mediaFile.contentType.toLowerCase()
    )
      ? mediaFile.contentType.toLowerCase()
      : "application/octet-stream";

    return new NextResponse(new Uint8Array(mediaFile.buffer), {
      status: 200,
      headers: {
        "Content-Type": safeMime,
        "Content-Length": String(mediaFile.buffer.byteLength),
        ...(isPubliclyApproved
          ? {
              ETag: etag,
              "Cache-Control": "public, max-age=31536000, immutable",
              "CDN-Cache-Control": "public, max-age=31536000, immutable",
            }
          : {
              "Cache-Control": "private, no-store",
            }),
        "Content-Security-Policy": "sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[api/media/[id]] error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal memuat berkas gambar dari Firestore." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
