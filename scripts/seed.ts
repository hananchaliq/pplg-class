/**
 * Skrip Pengisian Data Awal Opsional (Seed) ke Firebase Cloud Firestore — XII PPLG 1 MAKN Ende
 * Jalankan hanya jika ingin mengisi data contoh awal:
 *   pnpm run seed
 *   pnpm run seed -- --force   (timpa data yang sudah ada)
 */
import fs from "node:fs";
import path from "node:path";
import { doc, getDocs, collection, writeBatch } from "firebase/firestore";
import { generateInitialSeedData } from "../lib/seed-data";
import {
  COLLECTIONS,
  closeServerFirebase,
  getServerFirestore,
  stripUndefinedDeep,
} from "../lib/firebase";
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

async function commitInChunks(
  ops: Array<{ col: string; id: string; data: Record<string, unknown> }>
) {
  const db = await getServerFirestore();
  const CHUNK_SIZE = 350;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const slice = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of slice) {
      batch.set(doc(db, op.col, op.id), stripUndefinedDeep(op.data));
    }
    await batch.commit();
  }
}

async function main() {
  loadEnvLocal();
  const force = process.argv.includes("--force");
  const db = await getServerFirestore();

  if (!force) {
    const existingStudents = await getDocs(collection(db, COLLECTIONS.students));
    if (!existingStudents.empty) {
      console.log(
        `Database sudah berisi ${existingStudents.size} data siswa. Gunakan "--force" jika ingin menimpa dengan data contoh.`
      );
      return;
    }
  }

  console.log("=== Mengisi Data Awal XII PPLG 1 ke Firebase Cloud Firestore ===");
  const seed = generateInitialSeedData();
  const nowIso = new Date().toISOString();

  const ops: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];

  for (const s of seed.students) {
    ops.push({ col: COLLECTIONS.students, id: s.id, data: { ...s, created_at: nowIso } });
  }
  for (const t of seed.teachers) {
    ops.push({ col: COLLECTIONS.teachers, id: t.id, data: { ...t, created_at: nowIso } });
  }
  for (const m of seed.moments) {
    ops.push({
      col: COLLECTIONS.mediaItems,
      id: m.id,
      data: {
        id: m.id,
        channel: "gallery",
        title: `${m.category} | ${m.uploader_name}`,
        caption: m.caption,
        category: m.category,
        phase: m.phase,
        takenAt: m.taken_at,
        uploaderName: m.uploader_name,
        featured: m.featured,
        status: m.status,
        url: m.image_url,
        blobUrl: m.image_url,
        pathname: `gallery/${m.id}.webp`,
        createdAt: m.created_at || nowIso,
      },
    });
  }
  for (const d of seed.dreams) {
    const { cheers: _cheers, ...dreamDoc } = d;
    ops.push({
      col: COLLECTIONS.dreams,
      id: d.id,
      data: { ...dreamDoc, created_at: nowIso },
    });
  }
  for (const c of seed.dreamCheers) {
    ops.push({ col: COLLECTIONS.dreamCheers, id: c.id, data: { ...c, created_at: nowIso } });
  }
  for (const me of seed.memoryEntries) {
    ops.push({ col: COLLECTIONS.memoryEntries, id: me.id, data: { ...me, created_at: nowIso } });
  }
  for (const tc of seed.rawTimeCapsules) {
    ops.push({ col: COLLECTIONS.timeCapsules, id: tc.id, data: { ...tc, created_at: nowIso } });
  }
  for (const th of seed.thanksList) {
    ops.push({ col: COLLECTIONS.thanks, id: th.id, data: { ...th, created_at: nowIso } });
  }
  for (const w of seed.works) {
    ops.push({ col: COLLECTIONS.works, id: w.id, data: { ...w, created_at: nowIso } });
  }
  for (const p of seed.polls) {
    ops.push({ col: COLLECTIONS.polls, id: p.id, data: { ...p, created_at: nowIso } });
  }
  ops.push({
    col: COLLECTIONS.siteSettings,
    id: "main",
    data: {
      graduation_date: seed.settings.graduation_date,
      updated_at: nowIso,
    },
  });

  await commitInChunks(ops);
  await rebuildPublicSnapshot();
  console.log(`Selesai! ${ops.length} dokumen berhasil disimpan ke Firebase Cloud Firestore.`);
}

main()
  .catch((err) => {
    console.error("Seed gagal:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeServerFirebase();
  });
