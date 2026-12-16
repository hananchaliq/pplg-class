import crypto from "node:crypto";
import {
  Bytes,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { sanitizeText } from "@/lib/domain-logic";
import { detectImageMimeFromMagicBytes } from "@/lib/security";
import {
  COLLECTIONS,
  getServerFirestore,
  isFirebaseConfigured,
  stripUndefinedDeep,
} from "@/lib/firebase";
import type {
  ContentStatus,
  MomentPhase,
  MomentRow,
  StudentRow,
  WorkRow,
} from "@/lib/types";

export type MediaChannel =
  | "hero3d"
  | "yearbook"
  | "gallery"
  | "karya"
  | "students";

export const MEDIA_CHANNEL_PREFIXES: Record<MediaChannel, `${MediaChannel}/`> = {
  hero3d: "hero3d/",
  yearbook: "yearbook/",
  gallery: "gallery/",
  karya: "karya/",
  students: "students/",
};

export interface MediaItem {
  id: string;
  channel: MediaChannel;
  title: string;
  caption: string;
  category: string;
  phase: MomentPhase;
  takenAt: string;
  uploaderName: string;
  studentName?: string;
  studentId?: string;
  demoUrl?: string;
  repoUrl?: string;
  tags?: string[];
  featured: boolean;
  status: ContentStatus;
  /** URL gambar: `/api/media/<fileId>` (disimpan di Firestore `media_files`) atau URL eksternal aman */
  url: string;
  /** Alias kompatibilitas dengan antarmuka lama */
  blobUrl?: string;
  /** ID dokumen binary di koleksi Firestore `media_files` bila disimpan di Firestore */
  mediaFileId?: string;
  pathname: string;
  sizeBytes?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface PendingSubmissionItem {
  id: string;
  senderName: string;
  title: string;
  caption: string;
  category: string;
  channel: MediaChannel;
  phase: MomentPhase;
  takenAt: string;
  blobUrl: string;
  mediaFileId?: string;
  pathname: string;
  sizeBytes?: number;
  studentId?: string;
  studentName?: string;
  demoUrl?: string;
  repoUrl?: string;
  tags?: string[];
  status: "pending";
  createdAt: string;
}

export interface UploadMediaInput {
  channel: MediaChannel;
  buffer?: Buffer;
  contentType?: string;
  fileName?: string;
  existingUrl?: string;
  title?: string;
  caption: string;
  category?: string;
  phase?: MomentPhase;
  takenAt?: string;
  uploaderName?: string;
  studentName?: string;
  studentId?: string;
  demoUrl?: string;
  repoUrl?: string;
  tags?: string[];
  featured?: boolean;
  status?: ContentStatus;
  replaceExistingCategory?: boolean;
}

export interface CreatePendingSubmissionInput {
  channel?: MediaChannel | string;
  category?: string;
  buffer?: Buffer;
  contentType?: string;
  fileName?: string;
  existingUrl?: string;
  senderName: string;
  title?: string;
  caption: string;
  phase?: MomentPhase;
  takenAt?: string;
  studentId?: string;
  studentName?: string;
  demoUrl?: string;
  repoUrl?: string;
  tags?: string[];
}

export const MAX_PUBLIC_SUBMISSION_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_ADMIN_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB
export const MEDIA_INLINE_MAX_BYTES = 700_000; // <= 700 KB disimpan langsung di 1 dokumen Firestore
export const MEDIA_CHUNK_BYTES = 650_000; // > 700 KB dipecah aman ke subkoleksi chunks

export const ALLOWED_SUBMISSION_MIME_TYPES = new Set([
  "image/webp",
  "image/jpeg",
  "image/jpg",
  "image/png",
]);

/**
 * Fallback ilustrasi SVG lokal per-channel bila belum ada foto untuk channel tersebut di Firestore
 * agar scene 3D Polaroid, Buku Kenangan, dan Koran Galeri tetap terisi tanpa broken image.
 */
export const DEFAULT_LOCAL_MEDIA_FALLBACK: MediaItem[] = [
  {
    id: "fallback-hero-1",
    channel: "hero3d",
    title: "Foto Hero 3D | XII PPLG 1",
    caption: "Kebersamaan Keluarga Besar XII PPLG 1 di MAKN Ende",
    category: "Foto Hero 3D",
    phase: "XII",
    takenAt: "2026-03-10",
    uploaderName: "Arsip XII PPLG 1",
    featured: true,
    status: "approved",
    url: "/api/moment-illustration?title=Kebersamaan+XII+PPLG+1&phase=XII&category=Foto+Hero+3D&seed=101",
    blobUrl:
      "/api/moment-illustration?title=Kebersamaan+XII+PPLG+1&phase=XII&category=Foto+Hero+3D&seed=101",
    pathname: "hero3d/default-hero-1.webp",
    createdAt: "2026-03-10T08:00:00.000Z",
  },
  {
    id: "fallback-yearbook-cover",
    channel: "yearbook",
    title: "Foto Sampul Buku | XII PPLG 1",
    caption: "Keluarga Besar UNO · XII PPLG 1 MAKN Ende (2024–2027)",
    category: "Foto Sampul Buku",
    phase: "XII",
    takenAt: "2026-04-01",
    uploaderName: "Arsip XII PPLG 1",
    featured: true,
    status: "approved",
    url: "/api/moment-illustration?title=Keluarga+Besar+UNO+XII+PPLG+1&phase=XII&category=Foto+Sampul+Buku&seed=202",
    blobUrl:
      "/api/moment-illustration?title=Keluarga+Besar+UNO+XII+PPLG+1&phase=XII&category=Foto+Sampul+Buku&seed=202",
    pathname: "yearbook/default-cover.webp",
    createdAt: "2026-04-01T08:00:00.000Z",
  },
  {
    id: "fallback-gallery-x",
    channel: "gallery",
    title: "Momen Kelas | XII PPLG 1",
    caption:
      "Hari pertama orientasi jurusan PPLG dan baris kode perdana di ruang lab madrasah.",
    category: "Kebersamaan Kelas",
    phase: "X",
    takenAt: "2024-07-18",
    uploaderName: "Arsip XII PPLG 1",
    featured: true,
    status: "approved",
    url: "/api/moment-illustration?title=Orientasi+Kelas+X+PPLG+1&phase=X&category=Kebersamaan+Kelas&seed=301",
    blobUrl:
      "/api/moment-illustration?title=Orientasi+Kelas+X+PPLG+1&phase=X&category=Kebersamaan+Kelas&seed=301",
    pathname: "gallery/default-kelas-x.webp",
    createdAt: "2024-07-18T08:00:00.000Z",
  },
  {
    id: "fallback-gallery-xi",
    channel: "gallery",
    title: "Praktikum & Koding | XII PPLG 1",
    caption:
      "Begadang merakit proyek aplikasi dan persiapan PKL bersama satu angkatan.",
    category: "Praktikum & Koding",
    phase: "XI",
    takenAt: "2025-09-12",
    uploaderName: "Arsip XII PPLG 1",
    featured: true,
    status: "approved",
    url: "/api/moment-illustration?title=Praktikum+Lab+Kelas+XI&phase=XI&category=Praktikum+%26+Koding&seed=302",
    blobUrl:
      "/api/moment-illustration?title=Praktikum+Lab+Kelas+XI&phase=XI&category=Praktikum+%26+Koding&seed=302",
    pathname: "gallery/default-kelas-xi.webp",
    createdAt: "2025-09-12T08:00:00.000Z",
  },
  {
    id: "fallback-gallery-xii",
    channel: "gallery",
    title: "Perpisahan | XII PPLG 1",
    caption:
      "Senja terakhir di bangku kelas XII PPLG 1 MAKN Ende sebelum melangkah menuju mimpi masing-masing.",
    category: "Perpisahan",
    phase: "XII",
    takenAt: "2026-04-20",
    uploaderName: "Arsip XII PPLG 1",
    featured: true,
    status: "approved",
    url: "/api/moment-illustration?title=Senja+Terakhir+XII+PPLG+1&phase=XII&category=Perpisahan&seed=303",
    blobUrl:
      "/api/moment-illustration?title=Senja+Terakhir+XII+PPLG+1&phase=XII&category=Perpisahan&seed=303",
    pathname: "gallery/default-kelas-xii.webp",
    createdAt: "2026-04-20T08:00:00.000Z",
  },
];

export function isFirebaseMediaConfigured(): boolean {
  return isFirebaseConfigured();
}

export function extractMediaFileIdFromUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  const match = url.trim().match(/^\/api\/media\/([a-zA-Z0-9_-]{6,80})(?:\?.*)?$/);
  return match?.[1] ?? null;
}

export function normalizeChannel(
  channel?: string | null,
  category?: string | null
): MediaChannel {
  const c = (channel || "").trim().toLowerCase();
  if (c === "hero3d" || c === "hero") return "hero3d";
  if (c === "yearbook" || c === "kenangan") return "yearbook";
  if (c === "gallery" || c === "galeri") return "gallery";
  if (c === "karya" || c === "work" || c === "works") return "karya";
  if (c === "students" || c === "student" || c === "anggota") return "students";

  const cat = (category || "").trim();
  if (cat === "Foto Hero 3D") return "hero3d";
  if (
    cat === "Foto Sampul Buku" ||
    cat === "Foto Bersama Kelas" ||
    cat === "ID Card Sahabat Istimewa" ||
    cat === "ID Card Siswa"
  ) {
    return "yearbook";
  }
  if (cat === "Karya Siswa" || cat === "Proyek Siswa") return "karya";
  return "gallery";
}

function defaultCategoryForChannel(channel: MediaChannel): string {
  if (channel === "hero3d") return "Foto Hero 3D";
  if (channel === "yearbook") return "Foto Bersama Kelas";
  if (channel === "karya") return "Karya Siswa";
  if (channel === "students") return "ID Card Siswa";
  return "Kebersamaan Kelas";
}

function slugifyFileSegment(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "foto-kelas"
  );
}

function cleanField(val: string, maxLen: number): string {
  return sanitizeText(val).slice(0, maxLen);
}

export function parseImageDataUrl(dataUrl: string): {
  buffer: Buffer;
  contentType: string;
  extension: string;
} {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/i);
  if (!match) {
    throw new Error("Format data gambar tidak valid (harus base64 image).");
  }
  const contentType = match[1]!.toLowerCase();
  const buffer = Buffer.from(match[2]!, "base64");
  const extension = contentType.includes("webp")
    ? "webp"
    : contentType.includes("png")
      ? "png"
      : "jpg";
  return { buffer, contentType, extension };
}

/**
 * Pecah Buffer menjadi potongan-potongan maksimal `chunkBytes` untuk penyimpanan aman di Firestore.
 */
export function splitBufferIntoChunks(
  buffer: Buffer,
  chunkBytes = MEDIA_CHUNK_BYTES
): Buffer[] {
  const chunks: Buffer[] = [];
  for (let offset = 0; offset < buffer.byteLength; offset += chunkBytes) {
    chunks.push(buffer.subarray(offset, Math.min(offset + chunkBytes, buffer.byteLength)));
  }
  return chunks;
}

/**
 * Simpan berkas gambar terkompresi (WebP/JPEG/PNG) ke koleksi Firestore `media_files` (100% Spark Free).
 * - File <= 700 KB disimpan langsung sebagai Firestore Bytes di 1 dokumen (1 write).
 * - File > 700 KB dipecah otomatis ke subkoleksi `chunks` agar tidak pernah melanggar batas 1 MiB.
 */
export async function storeBinaryMediaInFirestore(params: {
  buffer: Buffer;
  contentType: string;
  channel: MediaChannel;
  pathname: string;
  maxBytes?: number;
}): Promise<{ fileId: string; url: string; sizeBytes: number }> {
  const maxBytes = params.maxBytes ?? MAX_ADMIN_UPLOAD_BYTES;
  if (params.buffer.byteLength <= 0) {
    throw new Error("Berkas gambar kosong.");
  }
  if (params.buffer.byteLength > maxBytes) {
    throw new Error(
      `Ukuran gambar melebihi batas maksimal ${Math.round(maxBytes / (1024 * 1024))} MB.`
    );
  }
  const detectedMime = detectImageMimeFromMagicBytes(params.buffer);
  if (
    !detectedMime ||
    !["image/webp", "image/jpeg", "image/png"].includes(detectedMime)
  ) {
    throw new Error(
      "Konten berkas tidak cocok dengan format gambar WebP, JPEG, atau PNG asli."
    );
  }
  const normalizedMime = detectedMime;

  const db = await getServerFirestore();
  const fileId = crypto.randomUUID().replace(/-/g, "");
  const nowIso = new Date().toISOString();
  const fileRef = doc(db, COLLECTIONS.mediaFiles, fileId);

  if (params.buffer.byteLength <= MEDIA_INLINE_MAX_BYTES) {
    await setDoc(fileRef, {
      id: fileId,
      contentType: normalizedMime,
      sizeBytes: params.buffer.byteLength,
      chunkCount: 1,
      inline: true,
      data: Bytes.fromUint8Array(new Uint8Array(params.buffer)),
      channel: params.channel,
      pathname: params.pathname,
      createdAt: nowIso,
    });
  } else {
    const chunks = splitBufferIntoChunks(params.buffer, MEDIA_CHUNK_BYTES);
    const batch = writeBatch(db);
    batch.set(fileRef, {
      id: fileId,
      contentType: normalizedMime,
      sizeBytes: params.buffer.byteLength,
      chunkCount: chunks.length,
      inline: false,
      channel: params.channel,
      pathname: params.pathname,
      createdAt: nowIso,
    });
    chunks.forEach((chunk, index) => {
      const chunkRef = doc(
        db,
        COLLECTIONS.mediaFiles,
        fileId,
        "chunks",
        String(index).padStart(4, "0")
      );
      batch.set(chunkRef, {
        index,
        data: Bytes.fromUint8Array(new Uint8Array(chunk)),
      });
    });
    await batch.commit();
  }

  return {
    fileId,
    url: `/api/media/${fileId}`,
    sizeBytes: params.buffer.byteLength,
  };
}

function bytesFieldToBuffer(raw: unknown): Buffer | null {
  if (!raw) return null;
  if (raw instanceof Bytes) {
    return Buffer.from(raw.toUint8Array());
  }
  if (raw instanceof Uint8Array) {
    return Buffer.from(raw);
  }
  if (typeof raw === "object" && "toUint8Array" in (raw as Record<string, unknown>)) {
    const fn = (raw as { toUint8Array?: () => Uint8Array }).toUint8Array;
    if (typeof fn === "function") {
      return Buffer.from(fn.call(raw));
    }
  }
  return null;
}

export async function isMediaFilePubliclyApproved(fileId: string): Promise<boolean> {
  if (!isFirebaseConfigured()) return false;
  const db = await getServerFirestore();
  const targetUrl = `/api/media/${fileId}`;
  const pendingSnap = await getDocs(
    query(
      collection(db, COLLECTIONS.mediaItems),
      where("url", "==", targetUrl),
      where("status", "==", "pending")
    )
  );
  return pendingSnap.empty;
}

/**
 * Baca berkas biner gambar dari koleksi Firestore `media_files` (termasuk penggabungan chunk otomatis).
 */
export async function readBinaryMediaFromFirestore(fileId: string): Promise<{
  buffer: Buffer;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
} | null> {
  if (!isFirebaseConfigured()) return null;
  const db = await getServerFirestore();
  const snap = await getDoc(doc(db, COLLECTIONS.mediaFiles, fileId));
  if (!snap.exists()) return null;

  const data = snap.data() as Record<string, unknown>;
  const contentType = String(data.contentType || "image/webp");
  const createdAt = String(data.createdAt || "");

  const inlineBuf = bytesFieldToBuffer(data.data);
  if (inlineBuf) {
    return {
      buffer: inlineBuf,
      contentType,
      sizeBytes: inlineBuf.byteLength,
      createdAt,
    };
  }

  const chunkCount = Number(data.chunkCount ?? 0);
  if (chunkCount <= 0) return null;

  const chunksSnap = await getDocs(
    collection(db, COLLECTIONS.mediaFiles, fileId, "chunks")
  );
  const ordered = chunksSnap.docs
    .map((d) => {
      const cd = d.data() as Record<string, unknown>;
      return {
        index: Number(cd.index ?? 0),
        buf: bytesFieldToBuffer(cd.data),
      };
    })
    .filter((c): c is { index: number; buf: Buffer } => c.buf !== null)
    .sort((a, b) => a.index - b.index);

  const expectedSize = Number(data.sizeBytes ?? 0);
  if (ordered.length !== chunkCount) return null;
  const combined = Buffer.concat(ordered.map((c) => c.buf));
  if (expectedSize > 0 && combined.byteLength !== expectedSize) return null;
  return {
    buffer: combined,
    contentType,
    sizeBytes: combined.byteLength,
    createdAt,
  };
}

/**
 * Hapus berkas biner di `media_files` jika sudah tidak direferensikan oleh item media/siswa/guru/karya lain.
 */
export async function deleteBinaryMediaIfUnused(
  fileId: string | null | undefined,
  options?: { excludeMediaItemId?: string; db?: Firestore }
): Promise<boolean> {
  if (!fileId) return false;
  const db = options?.db ?? (await getServerFirestore());
  const targetUrl = `/api/media/${fileId}`;

  const [mediaSnap, stuSnap, teaSnap, workSnap] = await Promise.all([
    getDocs(query(collection(db, COLLECTIONS.mediaItems), where("url", "==", targetUrl))),
    getDocs(query(collection(db, COLLECTIONS.students), where("photo_url", "==", targetUrl))),
    getDocs(query(collection(db, COLLECTIONS.teachers), where("photo_url", "==", targetUrl))),
    getDocs(query(collection(db, COLLECTIONS.works), where("image_url", "==", targetUrl))),
  ]);

  const remainingMediaRefs = mediaSnap.docs.filter(
    (d) => d.id !== options?.excludeMediaItemId
  );
  if (
    remainingMediaRefs.length > 0 ||
    !stuSnap.empty ||
    !teaSnap.empty ||
    !workSnap.empty
  ) {
    return false;
  }

  const chunksSnap = await getDocs(
    collection(db, COLLECTIONS.mediaFiles, fileId, "chunks")
  );
  const batch = writeBatch(db);
  for (const chDoc of chunksSnap.docs) {
    batch.delete(chDoc.ref);
  }
  batch.delete(doc(db, COLLECTIONS.mediaFiles, fileId));
  await batch.commit();
  return true;
}

function docDataToMediaItem(id: string, raw: Record<string, unknown>): MediaItem {
  const url = String(raw.url || raw.blobUrl || "");
  const channel = normalizeChannel(
    typeof raw.channel === "string" ? raw.channel : undefined,
    typeof raw.category === "string" ? raw.category : undefined
  );
  const rawPhase = String(raw.phase || "XII").toUpperCase();
  const phase: MomentPhase =
    rawPhase === "X" || rawPhase === "XI" || rawPhase === "XII" ? rawPhase : "XII";
  const rawStatus = String(raw.status || "approved");
  const status: ContentStatus =
    rawStatus === "pending" || rawStatus === "rejected" || rawStatus === "approved"
      ? rawStatus
      : "approved";

  return {
    id,
    channel,
    title: String(raw.title || ""),
    caption: String(raw.caption || ""),
    category: String(raw.category || defaultCategoryForChannel(channel)),
    phase,
    takenAt: String(raw.takenAt || ""),
    uploaderName: String(raw.uploaderName || "Admin XII PPLG 1"),
    ...(typeof raw.studentName === "string" && raw.studentName
      ? { studentName: raw.studentName }
      : {}),
    ...(typeof raw.studentId === "string" && raw.studentId
      ? { studentId: raw.studentId }
      : {}),
    ...(typeof raw.demoUrl === "string" && raw.demoUrl ? { demoUrl: raw.demoUrl } : {}),
    ...(typeof raw.repoUrl === "string" && raw.repoUrl ? { repoUrl: raw.repoUrl } : {}),
    ...(Array.isArray(raw.tags) && raw.tags.length > 0
      ? { tags: raw.tags.map(String) }
      : {}),
    featured: Boolean(raw.featured ?? status === "approved"),
    status,
    url,
    blobUrl: url,
    ...(typeof raw.mediaFileId === "string" && raw.mediaFileId
      ? { mediaFileId: raw.mediaFileId }
      : extractMediaFileIdFromUrl(url)
        ? { mediaFileId: extractMediaFileIdFromUrl(url)! }
        : {}),
    pathname: String(raw.pathname || `${MEDIA_CHANNEL_PREFIXES[channel]}${id}.webp`),
    ...(typeof raw.sizeBytes === "number" ? { sizeBytes: raw.sizeBytes } : {}),
    createdAt: String(raw.createdAt || new Date().toISOString()),
    ...(typeof raw.updatedAt === "string" ? { updatedAt: raw.updatedAt } : {}),
  };
}

export async function readAllMediaItemsFromFirestore(): Promise<MediaItem[]> {
  if (!isFirebaseConfigured()) return [];
  const db = await getServerFirestore();
  const snap = await getDocs(collection(db, COLLECTIONS.mediaItems));
  return snap.docs
    .map((d) => docDataToMediaItem(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function applyChannelFallbacks(
  items: MediaItem[],
  options?: { channel?: MediaChannel; includeFallbackIfEmpty?: boolean }
): { items: MediaItem[]; isFallback: boolean } {
  const useFallback = options?.includeFallbackIfEmpty !== false;

  if (options?.channel) {
    const channelItems = items.filter((item) => item.channel === options.channel);
    if (channelItems.length > 0 || !useFallback) {
      return { items: channelItems, isFallback: false };
    }
    const channelFallbacks = DEFAULT_LOCAL_MEDIA_FALLBACK.filter(
      (item) => item.channel === options.channel
    );
    return {
      items: channelFallbacks,
      isFallback: channelFallbacks.length > 0,
    };
  }

  if (!useFallback) {
    return { items, isFallback: false };
  }

  const channelsWithFallback: MediaChannel[] = ["hero3d", "yearbook", "gallery"];
  let combined = [...items];
  let usedAnyFallback = false;

  for (const ch of channelsWithFallback) {
    if (!items.some((item) => item.channel === ch)) {
      const chFallback = DEFAULT_LOCAL_MEDIA_FALLBACK.filter(
        (item) => item.channel === ch
      );
      combined = [...combined, ...chFallback];
      if (chFallback.length > 0) usedAnyFallback = true;
    }
  }

  return {
    items: combined,
    isFallback: usedAnyFallback && items.length === 0,
  };
}

export async function getMediaCatalog(options?: {
  includeFallbackIfEmpty?: boolean;
  includePending?: boolean;
  channel?: MediaChannel;
  preloadedItems?: MediaItem[];
}): Promise<{
  items: MediaItem[];
  storage: "firebase-firestore";
  isFallback: boolean;
}> {
  const allItems =
    options?.preloadedItems ?? (await readAllMediaItemsFromFirestore());
  const filtered = options?.includePending
    ? allItems
    : allItems.filter((item) => item.status === "approved");

  const resolved = applyChannelFallbacks(filtered, {
    channel: options?.channel,
    includeFallbackIfEmpty: options?.includeFallbackIfEmpty,
  });

  return {
    items: resolved.items,
    storage: "firebase-firestore",
    isFallback: resolved.isFallback,
  };
}

export function mediaItemToPendingSubmission(item: MediaItem): PendingSubmissionItem {
  return {
    id: item.id,
    senderName: item.uploaderName || item.studentName || "Siswa XII PPLG 1",
    title: item.title,
    caption: item.caption,
    category: item.category,
    channel: item.channel,
    phase: item.phase,
    takenAt: item.takenAt,
    blobUrl: item.url,
    ...(item.mediaFileId ? { mediaFileId: item.mediaFileId } : {}),
    pathname: item.pathname,
    ...(typeof item.sizeBytes === "number" ? { sizeBytes: item.sizeBytes } : {}),
    ...(item.studentId ? { studentId: item.studentId } : {}),
    ...(item.studentName ? { studentName: item.studentName } : {}),
    ...(item.demoUrl ? { demoUrl: item.demoUrl } : {}),
    ...(item.repoUrl ? { repoUrl: item.repoUrl } : {}),
    ...(item.tags ? { tags: item.tags } : {}),
    status: "pending",
    createdAt: item.createdAt,
  };
}

export function pendingSubmissionToMediaItem(item: PendingSubmissionItem): MediaItem {
  return {
    id: item.id,
    channel: item.channel,
    title: item.title,
    caption: item.caption,
    category: item.category,
    phase: item.phase,
    takenAt: item.takenAt,
    uploaderName: item.senderName,
    ...(item.studentName ? { studentName: item.studentName } : {}),
    ...(item.studentId ? { studentId: item.studentId } : {}),
    ...(item.demoUrl ? { demoUrl: item.demoUrl } : {}),
    ...(item.repoUrl ? { repoUrl: item.repoUrl } : {}),
    ...(item.tags ? { tags: item.tags } : {}),
    featured: false,
    status: "pending",
    url: item.blobUrl,
    blobUrl: item.blobUrl,
    ...(item.mediaFileId ? { mediaFileId: item.mediaFileId } : {}),
    pathname: item.pathname,
    ...(typeof item.sizeBytes === "number" ? { sizeBytes: item.sizeBytes } : {}),
    createdAt: item.createdAt,
  };
}

export async function readPendingMediaSubmissions(): Promise<{
  items: PendingSubmissionItem[];
  storage: "firebase-firestore";
}> {
  const db = await getServerFirestore();
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.mediaItems), where("status", "==", "pending"))
  );
  const items = snap.docs
    .map((d) =>
      mediaItemToPendingSubmission(
        docDataToMediaItem(d.id, d.data() as Record<string, unknown>)
      )
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    items,
    storage: "firebase-firestore",
  };
}

/**
 * Simpan kiriman foto publik (status `pending`) ke Firestore (`media_files` + `media_items`).
 */
export async function createPendingMediaSubmission(
  input: CreatePendingSubmissionInput
): Promise<{
  item: PendingSubmissionItem;
  storage: "firebase-firestore";
}> {
  const channel = normalizeChannel(input.channel, input.category);
  const category =
    cleanField(input.category || "", 80) || defaultCategoryForChannel(channel);
  const senderName =
    cleanField(input.senderName || "", 80) || "Siswa XII PPLG 1";
  const caption =
    cleanField(input.caption || "", 280) ||
    "Kiriman Kenangan XII PPLG 1 MAKN Ende";
  const title =
    cleanField(input.title || "", 140) || `${category} | ${senderName}`;
  const phase: MomentPhase =
    input.phase === "X" || input.phase === "XI" || input.phase === "XII"
      ? input.phase
      : "XII";
  const takenAt = cleanField(
    input.takenAt || new Date().toISOString().slice(0, 10),
    32
  );
  const studentId = input.studentId ? cleanField(input.studentId, 80) : undefined;
  const studentName = input.studentName
    ? cleanField(input.studentName, 100)
    : undefined;
  const demoUrl = input.demoUrl ? input.demoUrl.trim().slice(0, 300) : undefined;
  const repoUrl = input.repoUrl ? input.repoUrl.trim().slice(0, 300) : undefined;
  const tags = Array.isArray(input.tags)
    ? input.tags.map((t) => cleanField(t, 40)).filter(Boolean).slice(0, 8)
    : undefined;

  const slug = slugifyFileSegment(
    input.fileName || title || studentName || senderName || category
  );
  const timestamp = Date.now();
  const contentType = (input.contentType || "image/webp").toLowerCase();
  const ext = contentType.includes("png")
    ? "png"
    : contentType.includes("jpeg") || contentType.includes("jpg")
      ? "jpg"
      : "webp";
  const pathname = `pending/${timestamp}-${slug}.${ext}`;

  let finalUrl = (input.existingUrl || "").trim();
  let mediaFileId: string | undefined;
  let sizeBytes = input.buffer?.byteLength;

  if (input.buffer && input.buffer.byteLength > 0) {
    const stored = await storeBinaryMediaInFirestore({
      buffer: input.buffer,
      contentType,
      channel,
      pathname,
      maxBytes: MAX_PUBLIC_SUBMISSION_BYTES,
    });
    finalUrl = stored.url;
    mediaFileId = stored.fileId;
    sizeBytes = stored.sizeBytes;
  }

  if (!finalUrl) {
    throw new Error("Berkas foto atau gambar wajib disertakan.");
  }

  const db = await getServerFirestore();
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  const mediaDoc: MediaItem = stripUndefinedDeep({
    id,
    channel,
    title,
    caption,
    category,
    phase,
    takenAt,
    uploaderName: senderName,
    studentName,
    studentId,
    demoUrl,
    repoUrl,
    tags: tags && tags.length > 0 ? tags : undefined,
    featured: false,
    status: "pending",
    url: finalUrl,
    blobUrl: finalUrl,
    mediaFileId: mediaFileId ?? extractMediaFileIdFromUrl(finalUrl) ?? undefined,
    pathname,
    sizeBytes,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  try {
    await setDoc(doc(db, COLLECTIONS.mediaItems, id), mediaDoc);
  } catch (err) {
    if (mediaFileId) {
      await deleteBinaryMediaIfUnused(mediaFileId, { db }).catch(() => {});
    }
    throw err;
  }

  return {
    item: mediaItemToPendingSubmission(mediaDoc),
    storage: "firebase-firestore",
  };
}

/**
 * Upload media langsung oleh Admin (atau status pending dari /api/submit) ke Firestore (`media_files` + `media_items`).
 */
export async function uploadMediaToStore(input: UploadMediaInput): Promise<{
  item: MediaItem;
  storage: "firebase-firestore";
}> {
  const channel = normalizeChannel(input.channel, input.category);
  const category =
    cleanField(input.category || "", 80) || defaultCategoryForChannel(channel);
  const caption =
    cleanField(input.caption || "", 260) ||
    "Dokumentasi Kenangan XII PPLG 1 MAKN Ende";
  const uploaderName =
    cleanField(input.uploaderName || "", 80) || "Admin XII PPLG 1";
  const title =
    cleanField(input.title || "", 140) || `${category} | ${uploaderName}`;
  const phase: MomentPhase =
    input.phase === "X" || input.phase === "XI" || input.phase === "XII"
      ? input.phase
      : "XII";
  const takenAt = cleanField(
    input.takenAt || new Date().toISOString().slice(0, 10),
    32
  );
  const studentName = input.studentName
    ? cleanField(input.studentName, 100)
    : undefined;
  const studentId = input.studentId ? cleanField(input.studentId, 80) : undefined;
  const demoUrl = input.demoUrl ? input.demoUrl.trim().slice(0, 300) : undefined;
  const repoUrl = input.repoUrl ? input.repoUrl.trim().slice(0, 300) : undefined;
  const tags = Array.isArray(input.tags)
    ? input.tags.map((t) => cleanField(t, 40)).filter(Boolean).slice(0, 8)
    : undefined;
  const status: ContentStatus = input.status || "approved";
  const featured = input.featured ?? status === "approved";

  const prefix = MEDIA_CHANNEL_PREFIXES[channel];
  const slug = slugifyFileSegment(
    input.fileName || studentName || title || category || caption
  );
  const timestamp = Date.now();
  const ext = input.contentType?.includes("png")
    ? "png"
    : input.contentType?.includes("jpeg") || input.contentType?.includes("jpg")
      ? "jpg"
      : "webp";
  const pathname = `${prefix}${timestamp}-${slug}.${ext}`;

  let finalUrl = (input.existingUrl || "").trim();
  let mediaFileId: string | undefined;
  let sizeBytes = input.buffer?.byteLength;

  if (input.buffer && input.buffer.byteLength > 0) {
    const stored = await storeBinaryMediaInFirestore({
      buffer: input.buffer,
      contentType: input.contentType || "image/webp",
      channel,
      pathname,
      maxBytes:
        status === "pending" ? MAX_PUBLIC_SUBMISSION_BYTES : MAX_ADMIN_UPLOAD_BYTES,
    });
    finalUrl = stored.url;
    mediaFileId = stored.fileId;
    sizeBytes = stored.sizeBytes;
  } else if (finalUrl.startsWith("data:image/")) {
    const parsed = parseImageDataUrl(finalUrl);
    const stored = await storeBinaryMediaInFirestore({
      buffer: parsed.buffer,
      contentType: parsed.contentType,
      channel,
      pathname,
      maxBytes:
        status === "pending" ? MAX_PUBLIC_SUBMISSION_BYTES : MAX_ADMIN_UPLOAD_BYTES,
    });
    finalUrl = stored.url;
    mediaFileId = stored.fileId;
    sizeBytes = stored.sizeBytes;
  } else {
    mediaFileId = extractMediaFileIdFromUrl(finalUrl) ?? undefined;
  }

  if (!finalUrl) {
    throw new Error("Berkas gambar atau URL foto wajib tersedia untuk diunggah.");
  }

  const db = await getServerFirestore();
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  const newItem: MediaItem = stripUndefinedDeep({
    id,
    channel,
    title,
    caption,
    category,
    phase,
    takenAt,
    uploaderName,
    studentName,
    studentId,
    demoUrl,
    repoUrl,
    tags: tags && tags.length > 0 ? tags : undefined,
    featured,
    status,
    url: finalUrl,
    blobUrl: finalUrl,
    mediaFileId,
    pathname,
    sizeBytes,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  // Ganti item lama untuk kategori eksklusif (mis. Foto Sampul Buku) atau ID Card siswa yang sama
  if (status === "approved" && input.replaceExistingCategory && category) {
    const existingSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.mediaItems),
        where("channel", "==", channel),
        where("category", "==", category)
      )
    );
    for (const oldDoc of existingSnap.docs) {
      const oldData = docDataToMediaItem(
        oldDoc.id,
        oldDoc.data() as Record<string, unknown>
      );
      await deleteDoc(oldDoc.ref);
      if (oldData.mediaFileId && oldData.mediaFileId !== mediaFileId) {
        await deleteBinaryMediaIfUnused(oldData.mediaFileId, {
          excludeMediaItemId: oldDoc.id,
          db,
        }).catch(() => {});
      }
    }
  }

  if (
    status === "approved" &&
    (channel === "yearbook" || channel === "students") &&
    (studentId || studentName) &&
    category.startsWith("ID Card")
  ) {
    const allItems = await readAllMediaItemsFromFirestore();
    const targetNameLower = studentName?.toLowerCase();
    const prevStudentPhotos = allItems.filter(
      (i) =>
        (i.channel === "yearbook" || i.channel === "students") &&
        i.category.startsWith("ID Card") &&
        ((studentId && i.studentId === studentId) ||
          (targetNameLower && i.studentName?.toLowerCase() === targetNameLower))
    );
    for (const old of prevStudentPhotos) {
      await deleteDoc(doc(db, COLLECTIONS.mediaItems, old.id));
      if (old.mediaFileId && old.mediaFileId !== mediaFileId) {
        await deleteBinaryMediaIfUnused(old.mediaFileId, {
          excludeMediaItemId: old.id,
          db,
        }).catch(() => {});
      }
    }
  }

  try {
    await setDoc(doc(db, COLLECTIONS.mediaItems, id), newItem);
  } catch (err) {
    if (mediaFileId) {
      await deleteBinaryMediaIfUnused(mediaFileId, { db }).catch(() => {});
    }
    throw err;
  }

  return {
    item: newItem,
    storage: "firebase-firestore",
  };
}

/**
 * Admin ACC (Approve) item media di Firestore: ubah status menjadi `"approved"` dan `featured: true`.
 */
export async function approvePendingMediaSubmission(
  id: string,
  options?: {
    updatedCaption?: string;
    updatedTitle?: string;
    targetChannel?: MediaChannel;
    targetCategory?: string;
  }
): Promise<{
  approvedItem: MediaItem;
  remainingPending: number;
}> {
  const db = await getServerFirestore();
  const ref = doc(db, COLLECTIONS.mediaItems, id);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    throw new Error("Kiriman media tidak ditemukan di Firestore.");
  }

  const existing = docDataToMediaItem(snap.id, snap.data() as Record<string, unknown>);
  const targetChannel = options?.targetChannel || existing.channel;
  const nowIso = new Date().toISOString();

  const approvedItem: MediaItem = stripUndefinedDeep({
    ...existing,
    channel: targetChannel,
    caption: options?.updatedCaption
      ? cleanField(options.updatedCaption, 280)
      : existing.caption,
    title: options?.updatedTitle
      ? cleanField(options.updatedTitle, 140)
      : existing.title,
    category: options?.targetCategory
      ? cleanField(options.targetCategory, 80)
      : existing.category,
    pathname: existing.pathname.startsWith("pending/")
      ? `${MEDIA_CHANNEL_PREFIXES[targetChannel]}${existing.pathname.slice("pending/".length)}`
      : existing.pathname,
    status: "approved",
    featured: true,
    updatedAt: nowIso,
  });

  await setDoc(ref, approvedItem);

  const pendingSnap = await getDocs(
    query(collection(db, COLLECTIONS.mediaItems), where("status", "==", "pending"))
  );

  return {
    approvedItem,
    remainingPending: pendingSnap.size,
  };
}

/**
 * Perbarui status atau metadata item media di Firestore.
 */
export async function updateMediaItem(
  id: string,
  patch: Partial<
    Pick<MediaItem, "status" | "caption" | "category" | "phase" | "featured">
  >
): Promise<boolean> {
  if (patch.status === "approved") {
    try {
      await approvePendingMediaSubmission(id, {
        updatedCaption: patch.caption,
        targetCategory: patch.category,
      });
      return true;
    } catch {
      return false;
    }
  }

  if (patch.status === "rejected") {
    const res = await deleteMediaItem({ id });
    return res.deleted;
  }

  const db = await getServerFirestore();
  const ref = doc(db, COLLECTIONS.mediaItems, id);
  const snap = await getDoc(ref);
  if (!snap.exists()) return false;

  const updates = stripUndefinedDeep({
    ...(patch.status ? { status: patch.status } : {}),
    ...(typeof patch.caption === "string"
      ? { caption: cleanField(patch.caption, 280) }
      : {}),
    ...(typeof patch.category === "string"
      ? { category: cleanField(patch.category, 80) }
      : {}),
    ...(patch.phase ? { phase: patch.phase } : {}),
    ...(typeof patch.featured === "boolean" ? { featured: patch.featured } : {}),
    updatedAt: new Date().toISOString(),
  });

  await updateDoc(ref, updates);
  return true;
}

/**
 * Hapus item media dari `media_items` serta bersihkan biner fotonya di `media_files` bila tak dipakai lagi.
 */
export async function deleteMediaItem(idOrUrl: {
  id?: string;
  url?: string;
}): Promise<{
  deleted: boolean;
  removedItem: MediaItem | null;
}> {
  const db = await getServerFirestore();
  let target: MediaItem | null = null;

  if (idOrUrl.id) {
    const snap = await getDoc(doc(db, COLLECTIONS.mediaItems, idOrUrl.id));
    if (snap.exists()) {
      target = docDataToMediaItem(snap.id, snap.data() as Record<string, unknown>);
    }
  } else if (idOrUrl.url) {
    const snap = await getDocs(
      query(collection(db, COLLECTIONS.mediaItems), where("url", "==", idOrUrl.url))
    );
    const first = snap.docs[0];
    if (first) {
      target = docDataToMediaItem(first.id, first.data() as Record<string, unknown>);
    }
  }

  if (!target) {
    const orphanFileId = extractMediaFileIdFromUrl(idOrUrl.url);
    if (orphanFileId) {
      const cleaned = await deleteBinaryMediaIfUnused(orphanFileId, { db }).catch(
        () => false
      );
      return { deleted: cleaned, removedItem: null };
    }
    return { deleted: false, removedItem: null };
  }

  await deleteDoc(doc(db, COLLECTIONS.mediaItems, target.id));
  const fileId = target.mediaFileId || extractMediaFileIdFromUrl(target.url);
  if (fileId) {
    await deleteBinaryMediaIfUnused(fileId, {
      excludeMediaItemId: target.id,
      db,
    }).catch(() => {});
  }

  return {
    deleted: true,
    removedItem: target,
  };
}

export async function rejectPendingMediaSubmission(id: string): Promise<{
  rejectedItem: MediaItem | null;
  remainingPending: number;
}> {
  const delRes = await deleteMediaItem({ id });
  const pending = await readPendingMediaSubmissions();
  return {
    rejectedItem: delRes.removedItem,
    remainingPending: pending.items.length,
  };
}

export function mediaItemToMomentRow(item: MediaItem): MomentRow {
  return {
    id: item.id,
    image_url: item.url,
    caption: item.caption,
    taken_at: item.takenAt,
    category: item.channel === "hero3d" ? "Foto Hero 3D" : item.category,
    phase: item.phase,
    uploader_name: item.uploaderName,
    featured: item.featured,
    status: item.status,
    created_at: item.createdAt,
  };
}

export function mediaItemToWorkRow(item: MediaItem): WorkRow {
  return {
    id: item.id,
    student_id: item.studentId || item.id,
    student_name: item.studentName || item.uploaderName,
    title: item.title,
    description: item.caption,
    tags:
      Array.isArray(item.tags) && item.tags.length > 0
        ? item.tags
        : ["Full-Stack", "PPLG"],
    image_url: item.url,
    demo_url: item.demoUrl || "",
    repo_url: item.repoUrl || "",
    status: item.status,
  };
}

export function applyYearbookMediaToStudents(
  students: StudentRow[],
  mediaItems: MediaItem[]
): StudentRow[] {
  const yearbookPortraits = mediaItems.filter(
    (item) =>
      (item.channel === "yearbook" || item.channel === "students") &&
      item.category.startsWith("ID Card") &&
      item.status === "approved" &&
      (item.studentId || item.studentName)
  );
  if (yearbookPortraits.length === 0) return students;

  return students.map((stu) => {
    // Hormati pilihan privasi show_photo = false dan prioritaskan photo_url di dokumen students
    if (!stu.show_photo || (stu.photo_url && stu.photo_url.trim().length > 0)) {
      return stu;
    }
    const matched =
      yearbookPortraits.find((item) => item.studentId && item.studentId === stu.id) ??
      yearbookPortraits.find(
        (item) =>
          item.studentName &&
          item.studentName.toLowerCase() === stu.full_name.toLowerCase()
      );
    if (!matched) return stu;
    return {
      ...stu,
      photo_url: matched.url,
      show_photo: true,
    };
  });
}
