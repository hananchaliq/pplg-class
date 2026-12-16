import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { SubmitPayloadSchema, verifyClassCode } from "@/lib/domain-logic";
import { createPendingSubmission } from "@/lib/db";
import {
  checkRateLimit,
  detectImageMimeFromMagicBytes,
  getClientIp,
} from "@/lib/security";
import { sanitizeSafeUrl } from "@/lib/url-safety";
import {
  MAX_PUBLIC_SUBMISSION_BYTES,
  parseImageDataUrl,
} from "@/lib/media-store";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`submit:${ip}`, 15, 10 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Terlalu banyak kiriman dalam waktu singkat. Coba lagi sebentar ya.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSec) },
        }
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { ok: false, error: "Format JSON kiriman tidak valid." },
        { status: 400 }
      );
    }

    // Anti-bot honeypot check
    if (body && typeof body.honeypot === "string" && body.honeypot.length > 0) {
      return NextResponse.json(
        { ok: false, error: "Permintaan ditolak oleh pelindung spam." },
        { status: 400 }
      );
    }

    const parsed = SubmitPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Data kiriman belum lengkap atau melebihi batas karakter. Periksa kembali isianmu ya.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const payload = parsed.data;

    // Verifikasi kode kelas di sisi server
    if (!verifyClassCode(payload.classCode)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Kode kelas tidak sesuai. Periksa kembali kode akses XII PPLG 1.",
        },
        { status: 403 }
      );
    }

    if (
      (payload.type === "moment" || payload.type === "work") &&
      payload.imageDataUrl
    ) {
      const isDataImage = /^data:image\/(webp|jpeg|jpg|png);base64,.+/i.test(
        payload.imageDataUrl
      );
      const isHttpsUrl =
        payload.type === "work" && Boolean(sanitizeSafeUrl(payload.imageDataUrl));
      if (!isDataImage && !isHttpsUrl) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Format gambar harus berupa WebP, JPEG, PNG, atau tautan pratinjau valid.",
          },
          { status: 400 }
        );
      }
      if (payload.imageDataUrl.length > 2.85 * 1024 * 1024) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Ukuran file gambar melebihi batas maksimal 2 MB. Pastikan gambar sudah terkompresi.",
          },
          { status: 400 }
        );
      }

      if (payload.imageDataUrl.startsWith("data:image/")) {
        const parsedImg = parseImageDataUrl(payload.imageDataUrl);
        if (parsedImg.buffer.byteLength > MAX_PUBLIC_SUBMISSION_BYTES) {
          return NextResponse.json(
            {
              ok: false,
              error:
                "Ukuran file gambar melebihi batas maksimal 2 MB. Pastikan gambar sudah terkompresi.",
            },
            { status: 400 }
          );
        }

        const detectedMime = detectImageMimeFromMagicBytes(parsedImg.buffer);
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
      }
    }

    // Delegasikan langsung ke createPendingSubmission agar moment selalu masuk `gallery`
    // dan work selalu mencocokkan nama siswa asli dari Firestore `students`
    const created = await createPendingSubmission(payload);

    revalidatePath("/admin");

    return NextResponse.json({
      ok: true,
      submission: created,
      message:
        "Terima kasih! Kirimanmu sudah masuk ke antrean moderasi admin di Firebase Firestore dan akan tampil setelah disetujui.",
    });
  } catch (err) {
    console.error("[api/submit] error:", err);
    return NextResponse.json(
      { ok: false, error: "Terjadi kesalahan saat memproses kiriman." },
      { status: 500 }
    );
  }
}
