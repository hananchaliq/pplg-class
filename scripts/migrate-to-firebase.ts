/**
 * Skrip Migrasi Data Lama (Live URL / Vercel Blob / JSON Backup) ke Firebase Cloud Firestore
 *
 * Cara pakai:
 * 1) Dari website lama yang sedang live (publik + opsional admin):
 *    pnpm run migrate -- --source-url=https://domain-lama.vercel.app [--admin-passcode=ADMIN-MAKN-ENDE]
 * 2) Dari file JSON hasil export/backup (manifest.json Vercel Blob atau hasil /api/admin):
 *    pnpm run migrate -- --file=./backup.json
 *
 * Semua foto eksternal (mis. *.public.blob.vercel-storage.com / Supabase Storage)
 * otomatis diunduh dan disimpan ulang ke koleksi Firestore `media_files` (`/api/media/<id>`)
 * agar 100% mandiri di Firebase Spark Free tanpa ketergantungan layanan lama.
 */
import fs from "node:fs";
import path from "node:path";
import { doc, writeBatch } from "firebase/firestore";
import {
  COLLECTIONS,
  closeServerFirebase,
  getServerFirestore,
  stripUndefinedDeep,
} from "../lib/firebase";
import {
  normalizeChannel,
  parseImageDataUrl,
  storeBinaryMediaInFirestore,
  type MediaChannel,
} from "../lib/media-store";
import { detectImageMimeFromMagicBytes } from "../lib/security";
import { rebuildPublicSnapshot } from "../lib/db";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function getArg(name: string): string {
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() : "";
}

function stripNullsAndUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) {
      out[k] = v;
    }
  }
  return out;
}

const migratedUrlCache = new Map<string, string>();

async function rehostImageIfExternal(
  rawUrl: string | undefined,
  channel: MediaChannel,
  hint: string
): Promise<string> {
  const url = (rawUrl || "").trim();
  if (!url) return "";
  if (url.startsWith("/api/") || url.startsWith("data:image/svg+xml")) {
    return url;
  }

  const cached = migratedUrlCache.get(url);
  if (cached) return cached;

  try {
    if (url.startsWith("data:image/")) {
      const parsed = parseImageDataUrl(url);
      if (parsed.buffer.byteLength <= 4 * 1024 * 1024) {
        const stored = await storeBinaryMediaInFirestore({
          buffer: parsed.buffer,
          contentType: parsed.contentType,
          channel,
          pathname: `${channel}/migrated-${hint}.${parsed.extension}`,
        });
        migratedUrlCache.set(url, stored.url);
        return stored.url;
      }
      return "";
    }

    if (url.startsWith("https://") || url.startsWith("http://")) {
      const res = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return url;
      const buf = Buffer.from(await res.arrayBuffer());
      const detected = detectImageMimeFromMagicBytes(buf);
      if (
        detected &&
        ["image/webp", "image/jpeg", "image/png"].includes(detected) &&
        buf.byteLength <= 4 * 1024 * 1024
      ) {
        const ext = detected.includes("png")
          ? "png"
          : detected.includes("jpeg")
            ? "jpg"
            : "webp";
        const stored = await storeBinaryMediaInFirestore({
          buffer: buf,
          contentType: detected,
          channel,
          pathname: `${channel}/migrated-${hint}.${ext}`,
        });
        migratedUrlCache.set(url, stored.url);
        return stored.url;
      }
    }
  } catch (err) {
    console.warn(`[migrate] Gagal mengunduh ulang gambar (${url.slice(0, 80)}), mempertahankan URL asli:`, err);
  }

  return url;
}

async function fetchSourcePayload(): Promise<Record<string, unknown>> {
  const filePath = getArg("file");
  if (filePath) {
    const abs = path.resolve(process.cwd(), filePath);
    const parsed = JSON.parse(fs.readFileSync(abs, "utf8")) as Record<string, unknown>;
    if (parsed.records && typeof parsed.records === "object") {
      // Format manifest.json Vercel Blob
      return {
        ...(parsed.records as Record<string, unknown>),
        mediaItems: Array.isArray(parsed.items) ? parsed.items : [],
      };
    }
    return parsed.data && typeof parsed.data === "object"
      ? (parsed.data as Record<string, unknown>)
      : parsed;
  }

  const sourceUrl = getArg("source-url").replace(/\/+$/, "");
  const adminPasscode = getArg("admin-passcode");

  if (!sourceUrl) {
    throw new Error(
      "Sertakan --source-url=https://... atau --file=./backup.json untuk menjalankan migrasi."
    );
  }

  if (adminPasscode) {
    console.log(`Mengambil data lengkap (publik + pending + kapsul) via ${sourceUrl}/api/admin ...`);
    const loginRes = await fetch(`${sourceUrl}/api/admin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login", email: "", password: adminPasscode }),
    });
    const loginJson = (await loginRes.json()) as {
      ok?: boolean;
      data?: Record<string, unknown>;
      error?: string;
    };
    if (loginRes.ok && loginJson.ok && loginJson.data) {
      return loginJson.data;
    }
    console.warn(`Login admin gagal (${loginJson.error || loginRes.status}), fallback ke /api/content publik.`);
  }

  console.log(`Mengambil data publik via ${sourceUrl}/api/content ...`);
  const res = await fetch(`${sourceUrl}/api/content`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Gagal mengambil data dari ${sourceUrl}/api/content (HTTP ${res.status}).`);
  }
  return (await res.json()) as Record<string, unknown>;
}

async function main() {
  loadEnvLocal();
  const payload = await fetchSourcePayload();
  const db = await getServerFirestore();
  const nowIso = new Date().toISOString();

  const ops: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];

  const students = Array.isArray(payload.students)
    ? (payload.students as Array<Record<string, unknown>>)
    : [];
  for (const s of students) {
    const id = String(s.id || "");
    if (!id) continue;
    const photoUrl = await rehostImageIfExternal(
      String(s.photo_url || ""),
      "students",
      id
    );
    ops.push({
      col: COLLECTIONS.students,
      id,
      data: {
        ...s,
        id,
        photo_url: photoUrl,
        updated_at: nowIso,
      },
    });
  }

  const teachers = Array.isArray(payload.teachers)
    ? (payload.teachers as Array<Record<string, unknown>>)
    : [];
  for (const t of teachers) {
    const id = String(t.id || "");
    if (!id) continue;
    const photoUrl = await rehostImageIfExternal(
      String(t.photo_url || ""),
      "students",
      id
    );
    ops.push({
      col: COLLECTIONS.teachers,
      id,
      data: {
        ...t,
        id,
        photo_url: photoUrl,
        updated_at: nowIso,
      },
    });
  }

  const rawMedia = Array.isArray(payload.mediaItems)
    ? (payload.mediaItems as Array<Record<string, unknown>>)
    : [];
  const moments = Array.isArray(payload.moments)
    ? (payload.moments as Array<Record<string, unknown>>)
    : [];

  const seenMediaIds = new Set<string>();
  for (const item of rawMedia) {
    const id = String(item.id || "");
    if (!id || id.startsWith("fallback-")) continue;
    seenMediaIds.add(id);
    const channel = normalizeChannel(
      String(item.channel || ""),
      String(item.category || "")
    );
    const finalUrl = await rehostImageIfExternal(
      String(item.url || item.blobUrl || ""),
      channel,
      id
    );
    ops.push({
      col: COLLECTIONS.mediaItems,
      id,
      data: {
        ...item,
        id,
        channel,
        url: finalUrl,
        blobUrl: finalUrl,
        updatedAt: nowIso,
      },
    });
  }

  const pendingSubs = Array.isArray(payload.pendingSubmissions)
    ? (payload.pendingSubmissions as Array<Record<string, unknown>>)
    : [];
  for (const p of pendingSubs) {
    const id = String(p.id || "");
    if (!id || seenMediaIds.has(id)) continue;
    seenMediaIds.add(id);
    const channel = normalizeChannel(
      String(p.channel || ""),
      String(p.category || "")
    );
    const finalUrl = await rehostImageIfExternal(
      String(p.blobUrl || p.url || ""),
      channel,
      id
    );
    ops.push({
      col: COLLECTIONS.mediaItems,
      id,
      data: stripNullsAndUndefined({
        id,
        channel,
        title: String(p.title || ""),
        caption: String(p.caption || "Kiriman Kenangan XII PPLG 1"),
        category: String(p.category || "Kebersamaan Kelas"),
        phase: String(p.phase || "XII"),
        takenAt: String(p.takenAt || nowIso.slice(0, 10)),
        uploaderName: String(p.senderName || "Siswa XII PPLG 1"),
        studentName: p.studentName ? String(p.studentName) : undefined,
        studentId: p.studentId ? String(p.studentId) : undefined,
        demoUrl: p.demoUrl ? String(p.demoUrl) : undefined,
        repoUrl: p.repoUrl ? String(p.repoUrl) : undefined,
        tags: Array.isArray(p.tags) ? p.tags.map(String) : undefined,
        featured: false,
        status: "pending",
        url: finalUrl,
        blobUrl: finalUrl,
        pathname: String(p.pathname || `pending/${id}.webp`),
        createdAt: String(p.createdAt || nowIso),
        updatedAt: nowIso,
      }),
    });
  }

  for (const m of moments) {
    const id = String(m.id || "");
    if (!id || id.startsWith("fallback-") || seenMediaIds.has(id)) continue;
    const category = String(m.category || "Kebersamaan Kelas");
    const channel = normalizeChannel(undefined, category);
    const finalUrl = await rehostImageIfExternal(
      String(m.image_url || ""),
      channel,
      id
    );
    ops.push({
      col: COLLECTIONS.mediaItems,
      id,
      data: {
        id,
        channel,
        title: `${category} | ${String(m.uploader_name || "Arsip XII PPLG 1")}`,
        caption: String(m.caption || ""),
        category,
        phase: String(m.phase || "XII"),
        takenAt: String(m.taken_at || nowIso.slice(0, 10)),
        uploaderName: String(m.uploader_name || "Arsip XII PPLG 1"),
        featured: Boolean(m.featured ?? true),
        status: String(m.status || "approved"),
        url: finalUrl,
        blobUrl: finalUrl,
        pathname: `${channel}/${id}.webp`,
        createdAt: String(m.created_at || nowIso),
        updatedAt: nowIso,
      },
    });
  }

  const dreams = Array.isArray(payload.dreams)
    ? (payload.dreams as Array<Record<string, unknown>>)
    : [];
  const cheersMap = new Map<string, Record<string, unknown>>();
  for (const d of dreams) {
    const id = String(d.id || "");
    if (!id) continue;
    if (Array.isArray(d.cheers)) {
      for (const ch of d.cheers as Array<Record<string, unknown>>) {
        if (ch.id) cheersMap.set(String(ch.id), ch);
      }
    }
    const { cheers: _omit, ...dreamDoc } = d;
    ops.push({
      col: COLLECTIONS.dreams,
      id,
      data: { ...dreamDoc, id, updated_at: nowIso },
    });
  }

  const directCheers = Array.isArray(payload.dreamCheers)
    ? (payload.dreamCheers as Array<Record<string, unknown>>)
    : [];
  for (const ch of directCheers) {
    if (ch.id) cheersMap.set(String(ch.id), ch);
  }
  for (const [id, ch] of cheersMap.entries()) {
    ops.push({ col: COLLECTIONS.dreamCheers, id, data: { ...ch, id } });
  }

  const memories = Array.isArray(payload.memoryEntries)
    ? (payload.memoryEntries as Array<Record<string, unknown>>)
    : [];
  for (const me of memories) {
    const id = String(me.id || "");
    if (!id) continue;
    ops.push({ col: COLLECTIONS.memoryEntries, id, data: { ...me, id } });
  }

  const capsules = Array.isArray(payload.timeCapsules)
    ? (payload.timeCapsules as Array<Record<string, unknown>>)
    : Array.isArray(payload.rawTimeCapsules)
      ? (payload.rawTimeCapsules as Array<Record<string, unknown>>)
      : [];
  for (const tc of capsules) {
    const id = String(tc.id || "");
    if (!id || typeof tc.message !== "string") continue;
    const { is_unlocked: _omit, ...capDoc } = tc;
    ops.push({ col: COLLECTIONS.timeCapsules, id, data: { ...capDoc, id } });
  }

  const thanks = Array.isArray(payload.thanksList)
    ? (payload.thanksList as Array<Record<string, unknown>>)
    : [];
  for (const th of thanks) {
    const id = String(th.id || "");
    if (!id) continue;
    ops.push({ col: COLLECTIONS.thanks, id, data: { ...th, id } });
  }

  const works = Array.isArray(payload.works)
    ? (payload.works as Array<Record<string, unknown>>)
    : [];
  for (const w of works) {
    const id = String(w.id || "");
    if (!id || seenMediaIds.has(id)) continue;
    const finalImg = await rehostImageIfExternal(
      String(w.image_url || ""),
      "karya",
      id
    );
    ops.push({
      col: COLLECTIONS.works,
      id,
      data: { ...w, id, image_url: finalImg, updated_at: nowIso },
    });
  }

  const polls = Array.isArray(payload.polls)
    ? (payload.polls as Array<Record<string, unknown>>)
    : [];
  for (const p of polls) {
    const id = String(p.id || "");
    if (!id) continue;
    ops.push({ col: COLLECTIONS.polls, id, data: { ...p, id } });
  }

  const settings = payload.settings as { graduation_date?: string } | undefined;
  if (settings?.graduation_date) {
    ops.push({
      col: COLLECTIONS.siteSettings,
      id: "main",
      data: { graduation_date: settings.graduation_date, updated_at: nowIso },
    });
  }

  const BATCH_SIZE = 350;
  for (let i = 0; i < ops.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + BATCH_SIZE)) {
      batch.set(
        doc(db, op.col, op.id),
        stripUndefinedDeep(stripNullsAndUndefined(op.data))
      );
    }
    await batch.commit();
  }

  await rebuildPublicSnapshot();
  console.log(
    `Migrasi selesai! ${ops.length} dokumen & ${migratedUrlCache.size} gambar berhasil dipindahkan ke Firebase Cloud Firestore.`
  );
}

main()
  .catch((err) => {
    console.error("Migrasi gagal:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeServerFirebase();
  });
