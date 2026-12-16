import crypto from "node:crypto";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import {
  maskTimeCapsuleForPublic,
  sanitizeText,
  type SubmitPayload,
} from "@/lib/domain-logic";
import {
  COLLECTIONS,
  getFirebaseConfig,
  getServerFirestore,
  isFirebaseConfigured,
  stripUndefinedDeep,
} from "@/lib/firebase";
import {
  applyChannelFallbacks,
  applyYearbookMediaToStudents,
  approvePendingMediaSubmission,
  deleteBinaryMediaIfUnused,
  deleteMediaItem,
  extractMediaFileIdFromUrl,
  mediaItemToMomentRow,
  mediaItemToPendingSubmission,
  mediaItemToWorkRow,
  parseImageDataUrl,
  readAllMediaItemsFromFirestore,
  rejectPendingMediaSubmission,
  storeBinaryMediaInFirestore,
  updateMediaItem,
  uploadMediaToStore,
  type MediaItem,
  type PendingSubmissionItem,
} from "@/lib/media-store";
import type {
  ContentStatus,
  DreamCheerRow,
  DreamRow,
  MemoryEntryRow,
  MomentRow,
  PollWithOptions,
  StudentRow,
  TeacherRow,
  ThanksRow,
  TimeCapsuleRow,
  WorkRow,
} from "@/lib/types";

export interface RawTimeCapsuleStoreRow {
  id: string;
  author_name: string;
  recipient_label: string;
  message: string;
  unlock_at: string;
  status: ContentStatus;
  created_at?: string;
}

export interface MaterializedPublicSnapshot {
  version: 1;
  updatedAt: number;
  students: StudentRow[];
  teachers: TeacherRow[];
  mediaItems: MediaItem[];
  dreams: DreamRow[];
  dreamCheers: DreamCheerRow[];
  memoryEntries: MemoryEntryRow[];
  rawApprovedTimeCapsules: RawTimeCapsuleStoreRow[];
  thanksList: ThanksRow[];
  works: WorkRow[];
  polls: PollWithOptions[];
  settings: {
    graduation_date: string;
  };
}

interface FullFirestoreStore {
  students: StudentRow[];
  teachers: TeacherRow[];
  mediaItems: MediaItem[];
  moments: MomentRow[];
  dreams: DreamRow[];
  dreamCheers: DreamCheerRow[];
  memoryEntries: MemoryEntryRow[];
  rawTimeCapsules: RawTimeCapsuleStoreRow[];
  thanksList: ThanksRow[];
  works: WorkRow[];
  polls: PollWithOptions[];
  pendingSubmissions: PendingSubmissionItem[];
  settings: {
    graduation_date: string;
  };
  dbConnected: boolean;
  missingTables: boolean;
  dbError: string | null;
  updatedAt: number;
}

export const DEFAULT_GRADUATION_DATE = "2027-05-15T08:00:00+08:00";
const PUBLIC_SNAPSHOT_CACHE_TTL_MS = 10_000;
const MATERIALIZED_SNAPSHOT_MAX_BYTES = 800_000;
const PUBLIC_SNAPSHOT_DOC_ID = "public_snapshot";

let publicSnapshotMemoryCache: {
  data: MaterializedPublicSnapshot;
  expiresAt: number;
} | null = null;
let inFlightPublicSnapshot: Promise<{
  snapshot: MaterializedPublicSnapshot | null;
  dbConnected: boolean;
  dbError: string | null;
}> | null = null;

export function invalidatePublicDataCache() {
  publicSnapshotMemoryCache = null;
  inFlightPublicSnapshot = null;
}

function deterministicSeedFromId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0;
  }
  return (h % 900) + 100;
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) {
    map.set(item.id, item);
  }
  for (const item of primary) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

function normalizeStudent(id: string, s: Record<string, unknown>): StudentRow {
  const gender: StudentRow["gender"] = s.gender === "P" ? "P" : "L";
  const isActive = s.is_active !== undefined ? Boolean(s.is_active) : true;
  const railGroup = (s.rail_group ||
    (!isActive ? "moved" : gender === "P" ? "P1" : "L")) as StudentRow["rail_group"];
  return {
    id,
    slug: String(s.slug || id),
    full_name: String(s.full_name || ""),
    nickname: String(s.nickname || String(s.full_name || "").split(" ")[0] || ""),
    gender,
    is_active: isActive,
    show_photo: s.show_photo !== undefined ? Boolean(s.show_photo) : true,
    photo_url: String(s.photo_url || ""),
    bio: String(s.bio || ""),
    tags: Array.isArray(s.tags) ? s.tags.map(String) : [],
    links: Array.isArray(s.links)
      ? (s.links as Array<{ label?: unknown; href?: unknown }>)
          .map((l) => ({
            label: String(l?.label || ""),
            href: String(l?.href || ""),
          }))
          .filter((l) => l.label && l.href)
      : [],
    tone: (Number(s.tone || 1) as 1 | 2 | 3 | 4 | 5),
    rail_group: railGroup,
    sort_order: Number(s.sort_order ?? 0),
  };
}

function normalizeTeacher(id: string, t: Record<string, unknown>): TeacherRow {
  const rawGrp = String(t.grp || "kejuruan");
  const grp: TeacherRow["grp"] =
    rawGrp === "agama" || rawGrp === "akademik" || rawGrp === "kejuruan"
      ? rawGrp
      : "kejuruan";
  return {
    id,
    full_name: String(t.full_name || ""),
    title: String(t.title || ""),
    grp,
    is_homeroom: Boolean(t.is_homeroom ?? false),
    photo_url: String(t.photo_url || ""),
    message: String(t.message || ""),
    tone: (Number(t.tone || 1) as 1 | 2 | 3 | 4 | 5),
    sort_order: Number(t.sort_order ?? 0),
  };
}

function normalizeStatus(raw: unknown, fallback: ContentStatus = "approved"): ContentStatus {
  const s = String(raw || fallback);
  if (s === "pending" || s === "approved" || s === "rejected") return s;
  return fallback;
}

async function readFullCollectionsFromFirestore(
  db: Firestore
): Promise<FullFirestoreStore> {
  const [
    stuSnap,
    teaSnap,
    mediaItems,
    drmSnap,
    chrSnap,
    memSnap,
    capSnap,
    thkSnap,
    wrkSnap,
    polSnap,
    setSnap,
  ] = await Promise.all([
    getDocs(collection(db, COLLECTIONS.students)),
    getDocs(collection(db, COLLECTIONS.teachers)),
    readAllMediaItemsFromFirestore(),
    getDocs(collection(db, COLLECTIONS.dreams)),
    getDocs(collection(db, COLLECTIONS.dreamCheers)),
    getDocs(collection(db, COLLECTIONS.memoryEntries)),
    getDocs(collection(db, COLLECTIONS.timeCapsules)),
    getDocs(collection(db, COLLECTIONS.thanks)),
    getDocs(collection(db, COLLECTIONS.works)),
    getDocs(collection(db, COLLECTIONS.polls)),
    getDoc(doc(db, COLLECTIONS.siteSettings, "main")),
  ]);

  const rawStudents = stuSnap.docs
    .map((d) => normalizeStudent(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => a.sort_order - b.sort_order);
  const students = applyYearbookMediaToStudents(rawStudents, mediaItems);
  const studentMap = new Map(students.map((s) => [s.id, s]));

  const teachers = teaSnap.docs
    .map((d) => normalizeTeacher(d.id, d.data() as Record<string, unknown>))
    .sort(
      (a, b) =>
        (b.is_homeroom ? 1 : 0) - (a.is_homeroom ? 1 : 0) ||
        a.sort_order - b.sort_order
    );

  const momentMedia = mediaItems.filter(
    (item) =>
      item.channel === "hero3d" ||
      item.channel === "yearbook" ||
      item.channel === "gallery" ||
      item.channel === "students"
  );
  const moments = momentMedia.map(mediaItemToMomentRow);

  const pendingSubmissions = mediaItems
    .filter((item) => item.status === "pending")
    .map(mediaItemToPendingSubmission);

  const dreamCheers: DreamCheerRow[] = chrSnap.docs
    .map((d) => {
      const c = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        dream_id: String(c.dream_id || ""),
        author_name: String(c.author_name || ""),
        message: String(c.message || ""),
        status: normalizeStatus(c.status, "approved"),
        created_at: typeof c.created_at === "string" ? c.created_at : undefined,
      };
    })
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));

  const dreams: DreamRow[] = drmSnap.docs.map((d) => {
    const raw = d.data() as Record<string, unknown>;
    const stuId = String(raw.student_id || d.id);
    const stu = studentMap.get(stuId);
    const fallbackName = String(raw.student_name || "");
    return {
      id: d.id,
      student_id: stuId,
      student_name: stu?.full_name || fallbackName,
      student_nickname:
        stu?.nickname ||
        String(raw.student_nickname || fallbackName.split(" ")[0] || ""),
      dream: String(raw.dream || ""),
      reason: String(raw.reason || ""),
      paper_color: String(raw.paper_color || "#FFF7D6"),
      status: normalizeStatus(raw.status, "approved"),
      cheers: dreamCheers.filter(
        (c) => c.dream_id === d.id && c.status === "approved"
      ),
    };
  });

  const memoryEntries: MemoryEntryRow[] = memSnap.docs
    .map((d) => {
      const m = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        student_id: String(m.student_id || ""),
        author_name: String(m.author_name || ""),
        message: String(m.message || ""),
        decor_seed: Number(m.decor_seed ?? deterministicSeedFromId(d.id)),
        status: normalizeStatus(m.status, "pending"),
        created_at: typeof m.created_at === "string" ? m.created_at : undefined,
      };
    })
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));

  const rawTimeCapsules: RawTimeCapsuleStoreRow[] = capSnap.docs
    .map((d) => {
      const c = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        author_name: String(c.author_name || ""),
        recipient_label: String(c.recipient_label || "Untuk Kelas XII PPLG 1"),
        message: String(c.message || ""),
        unlock_at: String(c.unlock_at || new Date().toISOString()),
        status: normalizeStatus(c.status, "pending"),
        created_at: typeof c.created_at === "string" ? c.created_at : undefined,
      };
    })
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));

  const thanksList: ThanksRow[] = thkSnap.docs
    .map((d) => {
      const th = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        from_name: String(th.from_name || ""),
        to_name: String(th.to_name || ""),
        message: String(th.message || ""),
        status: normalizeStatus(th.status, "pending"),
        created_at: typeof th.created_at === "string" ? th.created_at : undefined,
      };
    })
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));

  const standaloneWorks: WorkRow[] = wrkSnap.docs.map((d) => {
    const w = d.data() as Record<string, unknown>;
    const stuId = String(w.student_id || "");
    const stu = studentMap.get(stuId);
    return {
      id: d.id,
      student_id: stuId,
      student_name: stu?.full_name || String(w.student_name || ""),
      title: String(w.title || ""),
      description: String(w.description || ""),
      tags: Array.isArray(w.tags) ? w.tags.map(String) : [],
      image_url: String(w.image_url || ""),
      demo_url: String(w.demo_url || ""),
      repo_url: String(w.repo_url || ""),
      status: normalizeStatus(w.status, "approved"),
    };
  });
  const worksFromMedia = mediaItems
    .filter((item) => item.channel === "karya")
    .map(mediaItemToWorkRow);
  const works = mergeById(worksFromMedia, standaloneWorks);

  const polls: PollWithOptions[] = polSnap.docs.map((d) => {
    const p = d.data() as Record<string, unknown>;
    const rawOpts = Array.isArray(p.options)
      ? (p.options as Array<Record<string, unknown>>)
      : [];
    const options = rawOpts.map((o) => ({
      id: String(o.id || ""),
      poll_id: d.id,
      label: String(o.label || ""),
      votes: Math.max(0, Number(o.votes ?? 0)),
    }));
    const totalVotes = options.reduce((acc, o) => acc + o.votes, 0);
    return {
      id: d.id,
      question: String(p.question || ""),
      is_open: p.is_open !== undefined ? Boolean(p.is_open) : true,
      options,
      total_votes: totalVotes,
    };
  });

  const setData = setSnap.exists()
    ? (setSnap.data() as Record<string, unknown>)
    : null;
  const graduationDate =
    typeof setData?.graduation_date === "string" && setData.graduation_date
      ? setData.graduation_date
      : DEFAULT_GRADUATION_DATE;

  return {
    students,
    teachers,
    mediaItems,
    moments,
    dreams,
    dreamCheers,
    memoryEntries,
    rawTimeCapsules,
    thanksList,
    works,
    polls,
    pendingSubmissions,
    settings: {
      graduation_date: graduationDate,
    },
    dbConnected: true,
    missingTables: false,
    dbError: null,
    updatedAt: Date.now(),
  };
}

export function buildMaterializedSnapshot(
  store: FullFirestoreStore
): MaterializedPublicSnapshot {
  const approvedMedia = store.mediaItems.filter((m) => m.status === "approved");
  const approvedCheers = store.dreamCheers.filter((c) => c.status === "approved");
  const approvedDreams = store.dreams
    .filter((d) => d.status === "approved")
    .map((d) => ({
      ...d,
      cheers: approvedCheers.filter((c) => c.dream_id === d.id),
    }));

  return {
    version: 1,
    updatedAt: Date.now(),
    students: store.students,
    teachers: store.teachers,
    mediaItems: approvedMedia,
    dreams: approvedDreams,
    dreamCheers: approvedCheers,
    memoryEntries: store.memoryEntries.filter((m) => m.status === "approved"),
    rawApprovedTimeCapsules: store.rawTimeCapsules.filter(
      (c) => c.status === "approved"
    ),
    thanksList: store.thanksList.filter((t) => t.status === "approved"),
    works: store.works.filter((w) => w.status === "approved"),
    polls: store.polls,
    settings: store.settings,
  };
}

/**
 * Bangun ulang dokumen snapshot terpublikasi (`system/public_snapshot`) agar halaman publik
 * hanya memakai 1 read Firestore per cold-load (hemat kuota Spark 50.000 read/hari).
 */
export async function rebuildPublicSnapshot(): Promise<MaterializedPublicSnapshot> {
  const db = await getServerFirestore();
  const full = await readFullCollectionsFromFirestore(db);
  const snapshot = buildMaterializedSnapshot(full);

  const payloadSize = Buffer.byteLength(JSON.stringify(snapshot), "utf8");
  const snapRef = doc(db, COLLECTIONS.system, PUBLIC_SNAPSHOT_DOC_ID);
  if (payloadSize <= MATERIALIZED_SNAPSHOT_MAX_BYTES) {
    await setDoc(snapRef, stripUndefinedDeep(snapshot));
  } else {
    // Jika suatu saat koleksi teks melampaui 800KB, hapus cache doc agar fallback ke koleksi langsung
    await deleteDoc(snapRef).catch(() => {});
  }

  publicSnapshotMemoryCache = {
    data: snapshot,
    expiresAt: Date.now() + PUBLIC_SNAPSHOT_CACHE_TTL_MS,
  };
  return snapshot;
}

async function syncPublicSnapshotOrInvalidate(): Promise<void> {
  try {
    await rebuildPublicSnapshot();
  } catch {
    invalidatePublicDataCache();
    try {
      const db = await getServerFirestore();
      await deleteDoc(doc(db, COLLECTIONS.system, PUBLIC_SNAPSHOT_DOC_ID));
    } catch {
      // Abaikan jika Firestore sementara tidak dapat diakses
    }
  }
}

async function loadPublicSnapshot(options?: {
  bypassMemoryCache?: boolean;
  rebuildFromCollections?: boolean;
}): Promise<{
  snapshot: MaterializedPublicSnapshot | null;
  dbConnected: boolean;
  dbError: string | null;
}> {
  const bypassMemory = Boolean(
    options?.bypassMemoryCache || options?.rebuildFromCollections
  );
  if (!isFirebaseConfigured()) {
    const cfg = getFirebaseConfig();
    return {
      snapshot: null,
      dbConnected: false,
      dbError: `Firebase Firestore belum dikonfigurasi. Lengkapi variabel: ${cfg.missingKeys.join(", ")}.`,
    };
  }

  if (
    !bypassMemory &&
    publicSnapshotMemoryCache &&
    publicSnapshotMemoryCache.expiresAt > Date.now()
  ) {
    return {
      snapshot: publicSnapshotMemoryCache.data,
      dbConnected: true,
      dbError: null,
    };
  }

  if (!bypassMemory && inFlightPublicSnapshot) {
    return inFlightPublicSnapshot;
  }

  const runner = (async () => {
    try {
      const db = await getServerFirestore();
      let snapshot: MaterializedPublicSnapshot | null = null;

      if (!options?.rebuildFromCollections) {
        const snapDoc = await getDoc(
          doc(db, COLLECTIONS.system, PUBLIC_SNAPSHOT_DOC_ID)
        );
        if (snapDoc.exists()) {
          snapshot = snapDoc.data() as MaterializedPublicSnapshot;
        }
      }

      if (!snapshot) {
        const full = await readFullCollectionsFromFirestore(db);
        snapshot = buildMaterializedSnapshot(full);
        const payloadSize = Buffer.byteLength(JSON.stringify(snapshot), "utf8");
        if (payloadSize <= MATERIALIZED_SNAPSHOT_MAX_BYTES) {
          await setDoc(
            doc(db, COLLECTIONS.system, PUBLIC_SNAPSHOT_DOC_ID),
            stripUndefinedDeep(snapshot)
          ).catch(() => {});
        }
      }

      publicSnapshotMemoryCache = {
        data: snapshot,
        expiresAt: Date.now() + PUBLIC_SNAPSHOT_CACHE_TTL_MS,
      };
      return { snapshot, dbConnected: true, dbError: null };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Gagal membaca data dari Firebase Cloud Firestore.";
      return { snapshot: null, dbConnected: false, dbError: message };
    }
  })();

  if (bypassMemory) return runner;

  inFlightPublicSnapshot = runner.finally(() => {
    inFlightPublicSnapshot = null;
  });
  return inFlightPublicSnapshot;
}

/**
 * Ambil seluruh data publik berstatus 'approved' dari Firebase Cloud Firestore.
 * Pesan Kapsul Waktu selalu di-mask secara dinamis di server bila `unlock_at > now`.
 */
export async function getPublicAppData(
  bypassCache: boolean | { bypassMemoryCache?: boolean; rebuildFromCollections?: boolean } = false
) {
  const opts =
    typeof bypassCache === "boolean"
      ? { bypassMemoryCache: bypassCache, rebuildFromCollections: bypassCache }
      : bypassCache;
  if (opts.rebuildFromCollections) {
    invalidatePublicDataCache();
  }

  const { snapshot, dbConnected, dbError } = await loadPublicSnapshot(opts);
  if (!snapshot) {
    return {
      students: [] as StudentRow[],
      teachers: [] as TeacherRow[],
      moments: [] as MomentRow[],
      dreams: [] as DreamRow[],
      memoryEntries: [] as MemoryEntryRow[],
      timeCapsules: [] as TimeCapsuleRow[],
      thanksList: [] as ThanksRow[],
      works: [] as WorkRow[],
      polls: [] as PollWithOptions[],
      settings: { graduation_date: DEFAULT_GRADUATION_DATE },
      firebaseConnected: false,
      supabaseConnected: false,
      dbConnected,
      missingTables: false,
      dbError,
      updatedAt: Date.now(),
    };
  }

  const nowMs = Date.now();
  const resolvedMedia = applyChannelFallbacks(snapshot.mediaItems, {
    includeFallbackIfEmpty: true,
  });
  const moments = resolvedMedia.items
    .filter(
      (item) =>
        item.channel === "hero3d" ||
        item.channel === "yearbook" ||
        item.channel === "gallery" ||
        item.channel === "students"
    )
    .map(mediaItemToMomentRow);

  const students = applyYearbookMediaToStudents(
    snapshot.students,
    resolvedMedia.items
  ).sort((a, b) => a.sort_order - b.sort_order);

  const teachers = [...snapshot.teachers].sort(
    (a, b) =>
      (b.is_homeroom ? 1 : 0) - (a.is_homeroom ? 1 : 0) ||
      a.sort_order - b.sort_order
  );

  const maskedCapsules: TimeCapsuleRow[] = snapshot.rawApprovedTimeCapsules.map(
    (c) => maskTimeCapsuleForPublic(c, nowMs)
  );

  const studentById = new Map(students.map((s) => [s.id, s]));
  const works = snapshot.works.map((w) => {
    const stu = studentById.get(w.student_id);
    return {
      ...w,
      student_name: stu?.full_name || w.student_name || "",
    };
  });

  const dreams = snapshot.dreams.map((d) => {
    const stu = studentById.get(d.student_id);
    return {
      ...d,
      student_name: stu?.full_name || d.student_name || "",
      student_nickname: stu?.nickname || d.student_nickname || "",
    };
  });

  return {
    students,
    teachers,
    moments,
    dreams,
    memoryEntries: snapshot.memoryEntries,
    timeCapsules: maskedCapsules,
    thanksList: snapshot.thanksList,
    works,
    polls: snapshot.polls,
    settings: snapshot.settings,
    firebaseConnected: true,
    supabaseConnected: true,
    dbConnected: true,
    missingTables: false,
    dbError: null,
    updatedAt: snapshot.updatedAt,
  };
}

/**
 * Simpan kiriman publik baru berstatus 'pending' ke koleksi Firestore terkait.
 */
export async function createPendingSubmission(
  payload: SubmitPayload,
  preUploadedItem?: { id: string; url: string; blobUrl?: string }
) {
  const db = await getServerFirestore();
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  if (payload.type === "moment") {
    if (preUploadedItem) {
      return {
        id: preUploadedItem.id,
        type: payload.type,
        status: "pending" as const,
        blobUrl: preUploadedItem.blobUrl || preUploadedItem.url,
      };
    }

    const seedNum = Math.floor(Math.random() * 99) + 1;
    let buffer: Buffer | undefined;
    let contentType = "image/webp";
    let existingUrl: string | undefined;

    if (payload.imageDataUrl?.startsWith("data:image/")) {
      const parsed = parseImageDataUrl(payload.imageDataUrl);
      buffer = parsed.buffer;
      contentType = parsed.contentType;
    } else if (payload.imageDataUrl && /^https?:\/\//i.test(payload.imageDataUrl)) {
      existingUrl = payload.imageDataUrl;
    } else {
      existingUrl = `/api/moment-illustration?seed=${seedNum}`;
    }

    const uploaded = await uploadMediaToStore({
      channel: "gallery",
      category: sanitizeText(payload.category),
      buffer,
      contentType,
      existingUrl,
      uploaderName: sanitizeText(payload.uploaderName),
      caption: sanitizeText(payload.caption),
      phase: payload.phase,
      takenAt: payload.takenAt || nowIso.slice(0, 10),
      status: "pending",
      featured: false,
    });

    return {
      id: uploaded.item.id,
      type: payload.type,
      status: "pending" as const,
      blobUrl: uploaded.item.url,
    };
  }

  if (payload.type === "work") {
    if (preUploadedItem) {
      return {
        id: preUploadedItem.id,
        type: payload.type,
        status: "pending" as const,
        blobUrl: preUploadedItem.blobUrl || preUploadedItem.url,
      };
    }

    const stuSnap = await getDoc(doc(db, COLLECTIONS.students, payload.studentId));
    const stuData = stuSnap.exists()
      ? (stuSnap.data() as Record<string, unknown>)
      : null;
    const studentName = String(stuData?.full_name || "Siswa XII PPLG 1");

    let buffer: Buffer | undefined;
    let contentType = "image/webp";
    let existingUrl: string | undefined;

    if (payload.imageDataUrl?.startsWith("data:image/")) {
      const parsed = parseImageDataUrl(payload.imageDataUrl);
      buffer = parsed.buffer;
      contentType = parsed.contentType;
    } else if (payload.imageDataUrl && /^https?:\/\//i.test(payload.imageDataUrl)) {
      existingUrl = payload.imageDataUrl;
    } else if (payload.demoUrl && /^https?:\/\//i.test(payload.demoUrl.trim())) {
      existingUrl = `https://api.microlink.io/?url=${encodeURIComponent(
        payload.demoUrl.trim()
      )}&screenshot=true&meta=false&embed=screenshot.url`;
    } else {
      existingUrl = `/api/moment-illustration?title=${encodeURIComponent(
        payload.title
      )}&phase=XII&category=Karya+Siswa&seed=404`;
    }

    const uploaded = await uploadMediaToStore({
      channel: "karya",
      category: "Karya Siswa",
      buffer,
      contentType,
      existingUrl,
      uploaderName: studentName,
      studentId: payload.studentId,
      studentName,
      title: sanitizeText(payload.title),
      caption: sanitizeText(payload.description),
      demoUrl: payload.demoUrl || "",
      repoUrl: payload.repoUrl || "",
      tags: payload.tags.map((t) => sanitizeText(t)),
      status: "pending",
      featured: false,
    });

    return {
      id: uploaded.item.id,
      type: payload.type,
      status: "pending" as const,
      blobUrl: uploaded.item.url,
    };
  }

  switch (payload.type) {
    case "memory": {
      await setDoc(doc(db, COLLECTIONS.memoryEntries, id), {
        id,
        student_id: payload.studentId,
        author_name: sanitizeText(payload.authorName),
        message: sanitizeText(payload.message),
        decor_seed: deterministicSeedFromId(id),
        status: "pending",
        created_at: nowIso,
      });
      return { id, type: payload.type, status: "pending" as const };
    }

    case "dream": {
      const stuSnap = await getDoc(doc(db, COLLECTIONS.students, payload.studentId));
      const stuData = stuSnap.exists()
        ? (stuSnap.data() as Record<string, unknown>)
        : null;
      const authorName = String(stuData?.full_name || "Siswa XII PPLG 1");
      const authorNick = String(
        stuData?.nickname || authorName.split(" ")[0] || "Siswa"
      );

      // Selalu buat dokumen pending baru agar kiriman publik tidak menimpa cita-cita approved milik teman sebelum disetujui admin
      await setDoc(doc(db, COLLECTIONS.dreams, id), {
        id,
        student_id: payload.studentId,
        student_name: authorName,
        student_nickname: authorNick,
        dream: sanitizeText(payload.dream),
        reason: sanitizeText(payload.reason),
        paper_color: payload.paperColor || "#FFF7D6",
        status: "pending",
        created_at: nowIso,
        updated_at: nowIso,
      });
      return { id, type: payload.type, status: "pending" as const };
    }

    case "dream_cheer": {
      await setDoc(doc(db, COLLECTIONS.dreamCheers, id), {
        id,
        dream_id: payload.dreamId,
        author_name: sanitizeText(payload.authorName),
        message: sanitizeText(payload.message),
        status: "pending",
        created_at: nowIso,
      });
      return { id, type: payload.type, status: "pending" as const };
    }

    case "time_capsule": {
      const unlockIso = new Date(payload.unlockAt).toISOString();
      const recipientLabel = sanitizeText(
        payload.recipientLabel || "Untuk Kelas XII PPLG 1"
      );
      await setDoc(doc(db, COLLECTIONS.timeCapsules, id), {
        id,
        author_name: sanitizeText(payload.authorName),
        recipient_label: recipientLabel,
        message: sanitizeText(payload.message),
        unlock_at: unlockIso,
        status: "pending",
        created_at: nowIso,
      });
      return { id, type: payload.type, status: "pending" as const };
    }

    case "thanks": {
      await setDoc(doc(db, COLLECTIONS.thanks, id), {
        id,
        from_name: sanitizeText(payload.fromName),
        to_name: sanitizeText(payload.toName),
        message: sanitizeText(payload.message),
        status: "pending",
        created_at: nowIso,
      });
      return { id, type: payload.type, status: "pending" as const };
    }
  }
}

/**
 * Rekam suara polling secara atomik dengan Transaksi Firestore + proteksi duplikat suara `voterHash`.
 */
export async function voteOnPoll(
  pollId: string,
  optionId: string,
  voterHash: string
): Promise<{ ok: boolean; error?: string; poll?: PollWithOptions }> {
  const db = await getServerFirestore();
  const pollRef = doc(db, COLLECTIONS.polls, pollId);
  const voteDocId = `${pollId}_${voterHash}`;
  const voteRef = doc(db, COLLECTIONS.pollVotes, voteDocId);

  const txResult = await runTransaction(db, async (tx) => {
    const [pollSnap, voteSnap] = await Promise.all([
      tx.get(pollRef),
      tx.get(voteRef),
    ]);

    if (!pollSnap.exists()) {
      return {
        ok: false as const,
        error: "Polling tidak ditemukan atau sudah dihapus.",
      };
    }

    const pData = pollSnap.data() as Record<string, unknown>;
    const rawOpts = Array.isArray(pData.options)
      ? (pData.options as Array<Record<string, unknown>>)
      : [];
    const currentOptions = rawOpts.map((o) => ({
      id: String(o.id || ""),
      poll_id: pollId,
      label: String(o.label || ""),
      votes: Math.max(0, Number(o.votes ?? 0)),
    }));
    const currentPoll: PollWithOptions = {
      id: pollId,
      question: String(pData.question || ""),
      is_open: pData.is_open !== undefined ? Boolean(pData.is_open) : true,
      options: currentOptions,
      total_votes: currentOptions.reduce((sum, o) => sum + o.votes, 0),
    };

    if (!currentPoll.is_open) {
      return {
        ok: false as const,
        error: "Polling ini sudah ditutup.",
        poll: currentPoll,
      };
    }

    if (voteSnap.exists()) {
      return {
        ok: false as const,
        error: "Perangkat ini sudah memberikan suara pada polling ini.",
        poll: currentPoll,
      };
    }

    const optExists = currentOptions.some((o) => o.id === optionId);
    if (!optExists) {
      return {
        ok: false as const,
        error: "Pilihan polling tidak ditemukan.",
        poll: currentPoll,
      };
    }

    const nextOptions = currentOptions.map((o) =>
      o.id === optionId ? { ...o, votes: o.votes + 1 } : o
    );
    const nextTotal = nextOptions.reduce((sum, o) => sum + o.votes, 0);
    const updatedPoll: PollWithOptions = {
      ...currentPoll,
      options: nextOptions,
      total_votes: nextTotal,
    };

    tx.set(voteRef, {
      poll_id: pollId,
      option_id: optionId,
      voter_hash: voterHash,
      created_at: new Date().toISOString(),
    });
    tx.update(pollRef, {
      options: nextOptions,
      total_votes: nextTotal,
      updated_at: new Date().toISOString(),
    });

    return { ok: true as const, poll: updatedPoll };
  });

  if (txResult.ok) {
    await syncPublicSnapshotOrInvalidate();
  }

  return txResult;
}

/**
 * Ambil data lengkap (termasuk item pending & kapsul waktu belum dibuka) khusus Dasbor Admin.
 */
export async function getAdminDashboardData() {
  const cfg = getFirebaseConfig();
  if (!cfg.configured) {
    return {
      students: [] as StudentRow[],
      teachers: [] as TeacherRow[],
      moments: [] as MomentRow[],
      dreams: [] as DreamRow[],
      dreamCheers: [] as DreamCheerRow[],
      memoryEntries: [] as MemoryEntryRow[],
      timeCapsules: [] as RawTimeCapsuleStoreRow[],
      thanksList: [] as ThanksRow[],
      works: [] as WorkRow[],
      polls: [] as PollWithOptions[],
      pendingSubmissions: [] as PendingSubmissionItem[],
      settings: { graduation_date: DEFAULT_GRADUATION_DATE },
      firebaseConnected: false,
      firebaseProjectId: cfg.projectId,
      firebaseDatabaseId: cfg.databaseId,
      blobConnected: false,
      supabaseConnected: false,
      dbConnected: false,
      missingTables: false,
      dbError: `Variabel Firebase belum lengkap: ${cfg.missingKeys.join(", ")}.`,
    };
  }

  try {
    const db = await getServerFirestore();
    const store = await readFullCollectionsFromFirestore(db);
    return {
      students: store.students,
      teachers: store.teachers,
      moments: store.moments,
      dreams: store.dreams,
      dreamCheers: store.dreamCheers,
      memoryEntries: store.memoryEntries,
      timeCapsules: store.rawTimeCapsules,
      thanksList: store.thanksList,
      works: store.works,
      polls: store.polls,
      pendingSubmissions: store.pendingSubmissions,
      settings: store.settings,
      firebaseConnected: true,
      firebaseProjectId: cfg.projectId,
      firebaseDatabaseId: cfg.databaseId,
      blobConnected: true,
      supabaseConnected: true,
      dbConnected: true,
      missingTables: false,
      dbError: null,
    };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Gagal terhubung ke Firebase Cloud Firestore.";
    return {
      students: [] as StudentRow[],
      teachers: [] as TeacherRow[],
      moments: [] as MomentRow[],
      dreams: [] as DreamRow[],
      dreamCheers: [] as DreamCheerRow[],
      memoryEntries: [] as MemoryEntryRow[],
      timeCapsules: [] as RawTimeCapsuleStoreRow[],
      thanksList: [] as ThanksRow[],
      works: [] as WorkRow[],
      polls: [] as PollWithOptions[],
      pendingSubmissions: [] as PendingSubmissionItem[],
      settings: { graduation_date: DEFAULT_GRADUATION_DATE },
      firebaseConnected: false,
      firebaseProjectId: cfg.projectId,
      firebaseDatabaseId: cfg.databaseId,
      blobConnected: false,
      supabaseConnected: false,
      dbConnected: false,
      missingTables: false,
      dbError: msg,
    };
  }
}

export type ModeratableTable =
  | "moments"
  | "dreams"
  | "dreamCheers"
  | "memoryEntries"
  | "timeCapsules"
  | "thanksList"
  | "works";

export async function moderateItem(
  table: ModeratableTable,
  id: string,
  status: ContentStatus,
  updatedText?: string
): Promise<boolean> {
  const db = await getServerFirestore();

  if (table === "moments" || table === "works") {
    const mediaRef = doc(db, COLLECTIONS.mediaItems, id);
    const mediaSnap = await getDoc(mediaRef);
    if (mediaSnap.exists()) {
      if (status === "approved") {
        await approvePendingMediaSubmission(id, {
          updatedCaption:
            updatedText && updatedText.trim().length > 0
              ? updatedText
              : undefined,
        });
      } else if (status === "rejected") {
        await rejectPendingMediaSubmission(id);
      } else {
        await updateMediaItem(id, {
          status,
          ...(updatedText && updatedText.trim().length > 0
            ? { caption: updatedText }
            : {}),
        });
      }
      await syncPublicSnapshotOrInvalidate();
      return true;
    }
  }

  const collectionMap: Record<
    Exclude<ModeratableTable, "moments">,
    { col: string; textField: string }
  > = {
    memoryEntries: { col: COLLECTIONS.memoryEntries, textField: "message" },
    dreams: { col: COLLECTIONS.dreams, textField: "dream" },
    dreamCheers: { col: COLLECTIONS.dreamCheers, textField: "message" },
    timeCapsules: { col: COLLECTIONS.timeCapsules, textField: "message" },
    thanksList: { col: COLLECTIONS.thanks, textField: "message" },
    works: { col: COLLECTIONS.works, textField: "description" },
  };

  if (table === "moments") return false;
  const target = collectionMap[table];
  const ref = doc(db, target.col, id);
  const snap = await getDoc(ref);
  if (!snap.exists()) return false;

  const cleanText =
    updatedText !== undefined && updatedText.trim().length > 0
      ? sanitizeText(updatedText)
      : undefined;

  await updateDoc(ref, {
    status,
    ...(cleanText ? { [target.textField]: cleanText } : {}),
    updated_at: new Date().toISOString(),
  });

  // Saat admin menyetujui dream baru untuk seorang siswa, gantikan dream approved lama miliknya agar 1 siswa = 1 dream aktif
  if (table === "dreams" && status === "approved") {
    const approvedData = snap.data() as Record<string, unknown>;
    const studentId = String(approvedData.student_id || "");
    if (studentId) {
      const olderSnap = await getDocs(
        query(
          collection(db, COLLECTIONS.dreams),
          where("student_id", "==", studentId),
          where("status", "==", "approved")
        )
      );
      for (const oldDoc of olderSnap.docs) {
        if (oldDoc.id !== id) {
          await deleteDoc(oldDoc.ref);
        }
      }
    }
  }

  await syncPublicSnapshotOrInvalidate();
  return true;
}

export async function deleteModeratedItem(
  table: ModeratableTable,
  id: string
): Promise<boolean> {
  const db = await getServerFirestore();

  if (table === "moments" || table === "works") {
    const res = await deleteMediaItem({ id });
    if (res.deleted) {
      await syncPublicSnapshotOrInvalidate();
      return true;
    }
  }

  if (table === "moments") return false;

  const colMap: Record<Exclude<ModeratableTable, "moments">, string> = {
    memoryEntries: COLLECTIONS.memoryEntries,
    dreams: COLLECTIONS.dreams,
    dreamCheers: COLLECTIONS.dreamCheers,
    timeCapsules: COLLECTIONS.timeCapsules,
    thanksList: COLLECTIONS.thanks,
    works: COLLECTIONS.works,
  };

  const ref = doc(db, colMap[table], id);
  const snap = await getDoc(ref);
  if (!snap.exists()) return false;

  const data = snap.data() as Record<string, unknown>;
  await deleteDoc(ref);

  if (table === "works" && typeof data.image_url === "string") {
    const fileId = extractMediaFileIdFromUrl(data.image_url);
    if (fileId) {
      await deleteBinaryMediaIfUnused(fileId, { db }).catch(() => {});
    }
  }

  await syncPublicSnapshotOrInvalidate();
  return true;
}

export async function updateSiteSettings(graduationDate: string) {
  const db = await getServerFirestore();
  await setDoc(
    doc(db, COLLECTIONS.siteSettings, "main"),
    {
      graduation_date: graduationDate,
      updated_at: new Date().toISOString(),
    },
    { merge: true }
  );
  await syncPublicSnapshotOrInvalidate();
  return { graduation_date: graduationDate };
}

export async function upsertStudentAdmin(
  student: Partial<StudentRow> & { full_name: string }
): Promise<StudentRow> {
  const db = await getServerFirestore();
  const stuId = student.id || crypto.randomUUID();
  const existingSnap = student.id
    ? await getDoc(doc(db, COLLECTIONS.students, student.id))
    : null;
  const existing = existingSnap?.exists()
    ? normalizeStudent(existingSnap.id, existingSnap.data() as Record<string, unknown>)
    : undefined;

  const cleanFullName = sanitizeText(student.full_name);
  const cleanNickname = sanitizeText(
    student.nickname || student.full_name.split(" ")[0] || ""
  );
  const cleanBio = sanitizeText(student.bio ?? existing?.bio ?? "");
  const cleanTags =
    student.tags !== undefined
      ? student.tags.map((t) => sanitizeText(t)).filter(Boolean)
      : (existing?.tags ?? []);
  const railGroup =
    student.rail_group ??
    existing?.rail_group ??
    (student.gender === "P" ? "P1" : "L");
  const isActive =
    student.is_active !== undefined ? student.is_active : railGroup !== "moved";
  const gender: StudentRow["gender"] =
    student.gender ||
    existing?.gender ||
    (railGroup === "P1" || railGroup === "P2" ? "P" : "L");

  const slug =
    existing?.slug ||
    student.slug ||
    `${cleanNickname.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${stuId.slice(0, 6)}`;

  let finalPhotoUrl =
    student.photo_url !== undefined
      ? student.photo_url
      : (existing?.photo_url ?? "");

  if (finalPhotoUrl.startsWith("data:image/")) {
    const parsed = parseImageDataUrl(finalPhotoUrl);
    const stored = await storeBinaryMediaInFirestore({
      buffer: parsed.buffer,
      contentType: parsed.contentType,
      channel: "students",
      pathname: `students/${Date.now()}-${slug}.${parsed.extension}`,
    });
    finalPhotoUrl = stored.url;
  }

  let sortOrder = existing?.sort_order;
  if (sortOrder === undefined) {
    const allStu = await getDocs(collection(db, COLLECTIONS.students));
    sortOrder = allStu.size + 1;
  }

  const payload: StudentRow = {
    id: stuId,
    slug,
    full_name: cleanFullName,
    nickname: cleanNickname,
    gender,
    is_active: isActive,
    show_photo: student.show_photo ?? existing?.show_photo ?? true,
    photo_url: finalPhotoUrl,
    bio: cleanBio,
    tags: cleanTags,
    links: student.links ?? existing?.links ?? [],
    tone: (student.tone ?? existing?.tone ?? (isActive ? 1 : 5)) as
      | 1
      | 2
      | 3
      | 4
      | 5,
    rail_group: railGroup,
    sort_order: sortOrder,
  };

  await setDoc(
    doc(db, COLLECTIONS.students, stuId),
    stripUndefinedDeep({
      ...payload,
      updated_at: new Date().toISOString(),
    })
  );

  // Bersihkan entri ID Card lama di media_items bila foto siswa diubah, dihapus, atau show_photo dimatikan
  if (
    !payload.show_photo ||
    !finalPhotoUrl ||
    (existing?.photo_url && existing.photo_url !== finalPhotoUrl)
  ) {
    const stalePortraits = await getDocs(
      query(
        collection(db, COLLECTIONS.mediaItems),
        where("studentId", "==", stuId)
      )
    );
    for (const pDoc of stalePortraits.docs) {
      const pData = pDoc.data() as Record<string, unknown>;
      const cat = String(pData.category || "");
      const url = String(pData.url || "");
      if (cat.startsWith("ID Card") && url !== finalPhotoUrl) {
        await deleteDoc(pDoc.ref).catch(() => {});
        const pFileId = extractMediaFileIdFromUrl(url);
        if (pFileId) {
          await deleteBinaryMediaIfUnused(pFileId, {
            excludeMediaItemId: pDoc.id,
            db,
          }).catch(() => {});
        }
      }
    }
  }

  if (existing?.photo_url && existing.photo_url !== finalPhotoUrl) {
    const oldFileId = extractMediaFileIdFromUrl(existing.photo_url);
    if (oldFileId) {
      await deleteBinaryMediaIfUnused(oldFileId, { db }).catch(() => {});
    }
  }

  await syncPublicSnapshotOrInvalidate();
  return payload;
}

export async function deleteStudentAdmin(id: string): Promise<boolean> {
  const db = await getServerFirestore();
  const ref = doc(db, COLLECTIONS.students, id);
  const snap = await getDoc(ref);
  if (!snap.exists()) return false;

  const oldPhoto = String((snap.data() as Record<string, unknown>).photo_url || "");
  await deleteDoc(ref);

  const oldFileId = extractMediaFileIdFromUrl(oldPhoto);
  if (oldFileId) {
    await deleteBinaryMediaIfUnused(oldFileId, { db }).catch(() => {});
  }

  await syncPublicSnapshotOrInvalidate();
  return true;
}

export async function upsertTeacherAdmin(
  teacher: Partial<TeacherRow> & { full_name: string; title: string }
): Promise<TeacherRow> {
  const db = await getServerFirestore();
  const teaId = teacher.id || crypto.randomUUID();
  const existingSnap = teacher.id
    ? await getDoc(doc(db, COLLECTIONS.teachers, teacher.id))
    : null;
  const existing = existingSnap?.exists()
    ? normalizeTeacher(existingSnap.id, existingSnap.data() as Record<string, unknown>)
    : undefined;

  const cleanFullName = sanitizeText(teacher.full_name);
  const cleanTitle = sanitizeText(teacher.title);
  const cleanMessage = sanitizeText(teacher.message ?? existing?.message ?? "");
  const isHomeroom = Boolean(
    teacher.is_homeroom ?? existing?.is_homeroom ?? false
  );

  let finalPhotoUrl =
    teacher.photo_url !== undefined
      ? teacher.photo_url
      : (existing?.photo_url ?? "");

  if (finalPhotoUrl.startsWith("data:image/")) {
    const parsed = parseImageDataUrl(finalPhotoUrl);
    const stored = await storeBinaryMediaInFirestore({
      buffer: parsed.buffer,
      contentType: parsed.contentType,
      channel: "students",
      pathname: `teachers/${Date.now()}-${teaId.slice(0, 8)}.${parsed.extension}`,
    });
    finalPhotoUrl = stored.url;
  }

  let sortOrder = isHomeroom ? 0 : existing?.sort_order;
  if (sortOrder === undefined) {
    const allTea = await getDocs(collection(db, COLLECTIONS.teachers));
    sortOrder = allTea.size + 1;
  }

  const payload: TeacherRow = {
    id: teaId,
    full_name: cleanFullName,
    title: cleanTitle,
    grp: (teacher.grp || existing?.grp || "kejuruan") as TeacherRow["grp"],
    is_homeroom: isHomeroom,
    photo_url: finalPhotoUrl,
    message: cleanMessage,
    tone: (teacher.tone ?? existing?.tone ?? (isHomeroom ? 3 : 1)) as
      | 1
      | 2
      | 3
      | 4
      | 5,
    sort_order: sortOrder,
  };

  if (isHomeroom) {
    const prevHomeroom = await getDocs(
      query(collection(db, COLLECTIONS.teachers), where("is_homeroom", "==", true))
    );
    const batch = writeBatch(db);
    for (const d of prevHomeroom.docs) {
      if (d.id !== teaId) {
        batch.update(d.ref, { is_homeroom: false });
      }
    }
    batch.set(
      doc(db, COLLECTIONS.teachers, teaId),
      stripUndefinedDeep({
        ...payload,
        updated_at: new Date().toISOString(),
      })
    );
    await batch.commit();
  } else {
    await setDoc(
      doc(db, COLLECTIONS.teachers, teaId),
      stripUndefinedDeep({
        ...payload,
        updated_at: new Date().toISOString(),
      })
    );
  }

  if (existing?.photo_url && existing.photo_url !== finalPhotoUrl) {
    const oldFileId = extractMediaFileIdFromUrl(existing.photo_url);
    if (oldFileId) {
      await deleteBinaryMediaIfUnused(oldFileId, { db }).catch(() => {});
    }
  }

  await syncPublicSnapshotOrInvalidate();
  return payload;
}

export async function deleteTeacherAdmin(id: string): Promise<boolean> {
  const db = await getServerFirestore();
  const ref = doc(db, COLLECTIONS.teachers, id);
  const snap = await getDoc(ref);
  if (!snap.exists()) return false;

  const oldPhoto = String((snap.data() as Record<string, unknown>).photo_url || "");
  await deleteDoc(ref);

  const oldFileId = extractMediaFileIdFromUrl(oldPhoto);
  if (oldFileId) {
    await deleteBinaryMediaIfUnused(oldFileId, { db }).catch(() => {});
  }

  await syncPublicSnapshotOrInvalidate();
  return true;
}

export async function createPollAdmin(question: string, options: string[]) {
  const cleanQuestion = sanitizeText(question);
  const cleanOptions = options
    .map((o) => sanitizeText(o))
    .filter((o) => o.length > 0);
  if (!cleanQuestion || cleanOptions.length < 2) {
    throw new Error("Pertanyaan dan minimal 2 pilihan jawaban wajib diisi.");
  }

  const db = await getServerFirestore();
  const pollId = crypto.randomUUID();
  const poll: PollWithOptions = {
    id: pollId,
    question: cleanQuestion,
    is_open: true,
    options: cleanOptions.map((label) => ({
      id: crypto.randomUUID(),
      poll_id: pollId,
      label,
      votes: 0,
    })),
    total_votes: 0,
  };

  await setDoc(doc(db, COLLECTIONS.polls, pollId), {
    ...poll,
    created_at: new Date().toISOString(),
  });

  await syncPublicSnapshotOrInvalidate();
  return pollId;
}

export async function deletePollAdmin(pollId: string): Promise<boolean> {
  const db = await getServerFirestore();
  const ref = doc(db, COLLECTIONS.polls, pollId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return false;

  const votesSnap = await getDocs(
    query(collection(db, COLLECTIONS.pollVotes), where("poll_id", "==", pollId))
  );
  const VOTE_BATCH_LIMIT = 350;
  for (let i = 0; i < votesSnap.docs.length; i += VOTE_BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const vDoc of votesSnap.docs.slice(i, i + VOTE_BATCH_LIMIT)) {
      batch.delete(vDoc.ref);
    }
    await batch.commit();
  }
  await deleteDoc(ref);

  await syncPublicSnapshotOrInvalidate();
  return true;
}
