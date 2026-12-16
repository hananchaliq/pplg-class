import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { isAuthorizedAdmin } from "@/lib/admin-auth";
import { verifyClassCode } from "@/lib/domain-logic";
import {
  checkRateLimit,
  detectImageMimeFromMagicBytes,
  getClientIp,
} from "@/lib/security";
import { sanitizeSafeUrl } from "@/lib/url-safety";
import {
  invalidatePublicDataCache,
  rebuildPublicSnapshot,
} from "@/lib/db";
import {
  ALLOWED_SUBMISSION_MIME_TYPES,
  MAX_PUBLIC_SUBMISSION_BYTES,
  approvePendingMediaSubmission,
  createPendingMediaSubmission,
  deleteMediaItem,
  isFirebaseMediaConfigured,
  normalizeChannel,
  parseImageDataUrl,
  readPendingMediaSubmissions,
  type MediaChannel,
} from "@/lib/media-store";
import type { MomentPhase } from "@/lib/types";

export const dynamic = "force-dynamic";

function revalidateAllSubmissionPages() {
  try {
    revalidateTag("media-manifest");
    revalidateTag("pending-manifest");
  } catch {
    // Abaikan jika revalidateTag dipanggil di luar konteks cache
  }
  revalidatePath("/");
  revalidatePath("/galeri");
  revalidatePath("/kenangan");
  revalidatePath("/karya");
  revalidatePath("/anggota");
  revalidatePath("/guru");
  revalidatePath("/dream-board");
  revalidatePath("/admin");
  revalidatePath("/", "layout");
}

function parsePhase(raw: unknown): MomentPhase {
  const s = String(raw || "XII").toUpperCase();
  if (s === "X" || s === "XI" || s === "XII") return s;
  return "XII";
}

/**
 * GET /api/submissions
 * Dilindungi sesi admin. Membaca daftar kiriman media berstatus `pending` dari Firestore.
 */
export async function GET(req: NextRequest) {
  try {
    if (!isAuthorizedAdmin(req)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Akses ditolak. Silakan masuk sebagai admin terlebih dahulu.",
        },
        { status: 401 }
      );
    }

    const { items, storage } = await readPendingMediaSubmissions();
    return NextResponse.json(
      {
        ok: true,
        storage,
        firebaseConfigured: isFirebaseMediaConfigured(),
        blobConfigured: isFirebaseMediaConfigured(),
        items,
        totalPending: items.length,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err) {
    console.error("[api/submissions GET] error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal membaca antrean kiriman media dari Firestore." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/submissions
 * Pengiriman foto oleh siswa/pengunjung (wajib kode kelas, maks 2MB, WebP/JPEG/PNG asli).
 * Menyimpan biner gambar ke `media_files` dan metadata `pending` ke `media_items` di Firestore.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`submissions:${ip}`, 10, 10 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Terlalu banyak unggahan dalam waktu singkat. Coba lagi sebentar ya.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSec) },
        }
      );
    }

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();

      const honeypot = String(formData.get("honeypot") || "").trim();
      if (honeypot.length > 0) {
        return NextResponse.json(
          { ok: false, error: "Permintaan ditolak oleh filter keamanan." },
          { status: 400 }
        );
      }

      const classCode = String(formData.get("classCode") || "").trim();
      if (!verifyClassCode(classCode)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Kode kelas tidak sesuai. Periksa kembali kode akses XII PPLG 1.",
          },
          { status: 403 }
        );
      }

      const fileEntry = formData.get("file");
      const rawExistingUrl = String(formData.get("existingUrl") || "").trim();
      const existingUrl = rawExistingUrl
        ? sanitizeSafeUrl(rawExistingUrl, { allowRelative: true })
        : "";
      const category = String(formData.get("category") || "").trim();
      const requestedChannel = normalizeChannel(
        String(formData.get("channel") || ""),
        category
      );
      const channel: MediaChannel =
        requestedChannel === "karya" ? "karya" : "gallery";
      const senderName = String(
        formData.get("senderName") ||
          formData.get("uploaderName") ||
          formData.get("studentName") ||
          "Siswa XII PPLG 1"
      ).trim();
      const title = String(formData.get("title") || "").trim();
      const caption = String(
        formData.get("caption") || formData.get("description") || ""
      ).trim();
      const phase = parsePhase(formData.get("phase"));
      const takenAt = String(formData.get("takenAt") || "").trim();
      const studentId = String(formData.get("studentId") || "").trim();
      const studentName = String(formData.get("studentName") || "").trim();
      const demoUrl = sanitizeSafeUrl(String(formData.get("demoUrl") || ""));
      const repoUrl = sanitizeSafeUrl(String(formData.get("repoUrl") || ""));
      const rawTags = String(formData.get("tags") || "").trim();
      const tags = rawTags
        ? rawTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : undefined;

      let buffer: Buffer | undefined;
      let fileContentType = "image/webp";
      let fileName = "kiriman-kelas.webp";

      if (fileEntry && typeof fileEntry !== "string") {
        if (fileEntry.size > MAX_PUBLIC_SUBMISSION_BYTES) {
          return NextResponse.json(
            {
              ok: false,
              error:
                "Ukuran file gambar melebihi batas maksimal 2 MB. Pastikan gambar sudah dikompresi.",
            },
            { status: 400 }
          );
        }
        const mime = (fileEntry.type || "image/webp").toLowerCase();
        if (!ALLOWED_SUBMISSION_MIME_TYPES.has(mime)) {
          return NextResponse.json(
            {
              ok: false,
              error:
                "Tipe file tidak valid. Hanya menerima image/webp, image/jpeg, atau image/png.",
            },
            { status: 400 }
          );
        }
        const arrayBuf = await fileEntry.arrayBuffer();
        buffer = Buffer.from(arrayBuf);
        const detectedMime = detectImageMimeFromMagicBytes(buffer);
        if (
          !detectedMime ||
          !["image/webp", "image/jpeg", "image/png"].includes(detectedMime)
        ) {
          return NextResponse.json(
            {
              ok: false,
              error:
                "Konten berkas tidak cocok dengan format gambar WebP, JPEG, atau PNG yang valid.",
            },
            { status: 400 }
          );
        }
        fileContentType = detectedMime;
        fileName = fileEntry.name || "kiriman-kelas.webp";
      } else if (!existingUrl) {
        return NextResponse.json(
          {
            ok: false,
            error: "Berkas foto wajib dipilih untuk dikirim ke antrean moderasi.",
          },
          { status: 400 }
        );
      }

      const created = await createPendingMediaSubmission({
        channel,
        category: category || undefined,
        buffer,
        contentType: fileContentType,
        fileName,
        existingUrl: existingUrl || undefined,
        senderName,
        title: title || undefined,
        caption: caption || "Kiriman Kenangan XII PPLG 1 MAKN Ende",
        phase,
        takenAt: takenAt || undefined,
        studentId: studentId || undefined,
        studentName: studentName || undefined,
        demoUrl: demoUrl || undefined,
        repoUrl: repoUrl || undefined,
        tags,
      });

      revalidatePath("/admin");

      return NextResponse.json({
        ok: true,
        storage: created.storage,
        item: created.item,
        blobUrl: created.item.blobUrl,
        message:
          "Foto berhasil dikirim ke antrean moderasi admin di Firebase Firestore!",
      });
    }

    // Mode JSON (imageDataUrl atau existingUrl)
    const body = await req.json();
    if (
      typeof body?.honeypot === "string" &&
      body.honeypot.trim().length > 0
    ) {
      return NextResponse.json(
        { ok: false, error: "Permintaan ditolak oleh filter keamanan." },
        { status: 400 }
      );
    }

    const jsonClassCode = String(body?.classCode || "").trim();
    if (!verifyClassCode(jsonClassCode)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Kode kelas tidak sesuai. Periksa kembali kode akses XII PPLG 1.",
        },
        { status: 403 }
      );
    }

    const category = String(body?.category || "").trim();
    const requestedChannel = normalizeChannel(
      typeof body?.channel === "string" ? body.channel : "",
      category
    );
    const channel: MediaChannel =
      requestedChannel === "karya" ? "karya" : "gallery";
    const senderName = String(
      body?.senderName ||
        body?.uploaderName ||
        body?.studentName ||
        "Siswa XII PPLG 1"
    ).trim();
    const title = String(body?.title || "").trim();
    const caption = String(
      body?.caption || body?.description || "Kiriman Kenangan XII PPLG 1"
    ).trim();
    const rawImage = String(body?.imageDataUrl || body?.imageUrl || "").trim();
    const existingUrl = sanitizeSafeUrl(
      typeof body?.existingUrl === "string" ? body.existingUrl : "",
      { allowRelative: true }
    );

    let buffer: Buffer | undefined;
    let fileContentType = "image/webp";
    let finalExistingUrl = existingUrl;

    if (rawImage.startsWith("data:image/")) {
      if (rawImage.length > 2.85 * 1024 * 1024) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Ukuran file gambar melebihi batas maksimal 2 MB. Pastikan gambar sudah dikompresi.",
          },
          { status: 400 }
        );
      }
      const parsed = parseImageDataUrl(rawImage);
      if (parsed.buffer.byteLength > MAX_PUBLIC_SUBMISSION_BYTES) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Ukuran file gambar melebihi batas maksimal 2 MB. Pastikan gambar sudah dikompresi.",
          },
          { status: 400 }
        );
      }
      if (!ALLOWED_SUBMISSION_MIME_TYPES.has(parsed.contentType)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Tipe file tidak valid. Hanya menerima image/webp, image/jpeg, atau image/png.",
          },
          { status: 400 }
        );
      }
      const detectedMime = detectImageMimeFromMagicBytes(parsed.buffer);
      if (
        !detectedMime ||
        !["image/webp", "image/jpeg", "image/png"].includes(detectedMime)
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Konten gambar tidak valid. Hanya menerima berkas WebP, JPEG, atau PNG asli.",
          },
          { status: 400 }
        );
      }
      buffer = parsed.buffer;
      fileContentType = detectedMime;
    } else if (rawImage) {
      finalExistingUrl = sanitizeSafeUrl(rawImage, { allowRelative: true });
    }

    if (!buffer && !finalExistingUrl) {
      return NextResponse.json(
        { ok: false, error: "Data gambar atau file foto wajib disertakan." },
        { status: 400 }
      );
    }

    const created = await createPendingMediaSubmission({
      channel,
      category: category || undefined,
      buffer,
      contentType: fileContentType,
      fileName: typeof body?.fileName === "string" ? body.fileName : undefined,
      existingUrl: finalExistingUrl || undefined,
      senderName,
      title: title || undefined,
      caption,
      phase: parsePhase(body?.phase),
      takenAt: typeof body?.takenAt === "string" ? body.takenAt : undefined,
      studentId:
        typeof body?.studentId === "string" ? body.studentId : undefined,
      studentName:
        typeof body?.studentName === "string" ? body.studentName : undefined,
      demoUrl:
        sanitizeSafeUrl(
          typeof body?.demoUrl === "string" ? body.demoUrl : ""
        ) || undefined,
      repoUrl:
        sanitizeSafeUrl(
          typeof body?.repoUrl === "string" ? body.repoUrl : ""
        ) || undefined,
      tags: Array.isArray(body?.tags) ? body.tags.map(String) : undefined,
    });

    revalidatePath("/admin");

    return NextResponse.json({
      ok: true,
      storage: created.storage,
      item: created.item,
      blobUrl: created.item.blobUrl,
      message:
        "Foto berhasil dikirim ke antrean moderasi admin di Firebase Firestore!",
    });
  } catch (err) {
    console.error("[api/submissions POST] error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan kiriman foto ke antrean." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/submissions
 * Dilindungi sesi admin. Menangani aksi moderasi approve/reject di Firestore.
 */
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const bodyToken =
      typeof body?.sessionToken === "string" ? body.sessionToken : undefined;

    if (!isAuthorizedAdmin(req, bodyToken)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Akses ditolak. Silakan masuk sebagai admin terlebih dahulu.",
        },
        { status: 401 }
      );
    }

    const id = String(body?.id || "").trim();
    const action = String(body?.action || body?.status || "")
      .trim()
      .toLowerCase();

    if (!id) {
      return NextResponse.json(
        { ok: false, error: "ID kiriman wajib disertakan." },
        { status: 400 }
      );
    }

    if (action === "approve" || action === "approved" || action === "acc") {
      const targetChannel: MediaChannel | undefined = body?.channel
        ? normalizeChannel(String(body.channel), body?.category)
        : undefined;
      const result = await approvePendingMediaSubmission(id, {
        updatedCaption:
          typeof body?.updatedText === "string"
            ? body.updatedText
            : typeof body?.caption === "string"
              ? body.caption
              : undefined,
        updatedTitle:
          typeof body?.title === "string" ? body.title : undefined,
        targetChannel,
        targetCategory:
          typeof body?.category === "string" ? body.category : undefined,
      });

      await rebuildPublicSnapshot().catch(() => invalidatePublicDataCache());
      revalidateAllSubmissionPages();

      return NextResponse.json({
        ok: true,
        action: "approved",
        approvedItem: result.approvedItem,
        remainingPending: result.remainingPending,
        message:
          "Kiriman berhasil di-ACC di Firebase Firestore dan langsung tampil di halaman publik!",
      });
    }

    if (
      action === "reject" ||
      action === "rejected" ||
      action === "tolak" ||
      action === "delete"
    ) {
      const delRes = await deleteMediaItem({ id });
      const pending = await readPendingMediaSubmissions();

      await rebuildPublicSnapshot().catch(() => invalidatePublicDataCache());
      revalidateAllSubmissionPages();

      return NextResponse.json({
        ok: true,
        action: "rejected",
        rejectedItem: delRes.removedItem,
        remainingPending: pending.items.length,
        message:
          "Kiriman ditolak. Data dan berkas gambar telah dihapus permanen dari Firestore.",
      });
    }

    return NextResponse.json(
      {
        ok: false,
        error: "Aksi moderasi tidak dikenali. Gunakan 'approve' atau 'reject'.",
      },
      { status: 400 }
    );
  } catch (err) {
    console.error("[api/submissions PATCH] error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal memproses moderasi kiriman di Firestore." },
      { status: 500 }
    );
  }
}
