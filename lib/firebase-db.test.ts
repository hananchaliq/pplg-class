import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { stripUndefinedDeep } from "./firebase.ts";
import {
  applyChannelFallbacks,
  applyYearbookMediaToStudents,
  extractMediaFileIdFromUrl,
  mediaItemToMomentRow,
  mediaItemToWorkRow,
  splitBufferIntoChunks,
  type MediaItem,
} from "./media-store.ts";
import type { StudentRow } from "./types.ts";

describe("Firebase Firestore Media & Helpers — XII PPLG 1", () => {
  it("stripUndefinedDeep removes undefined properties recursively without mutating input", () => {
    const input = {
      id: "doc-1",
      title: "Kenangan",
      optional: undefined,
      nested: {
        keep: true,
        drop: undefined,
      },
      list: ["a", undefined, "b"],
    };

    const cleaned = stripUndefinedDeep(input);
    assert.equal("optional" in cleaned, false);
    assert.equal("drop" in cleaned.nested, false);
    assert.deepEqual(cleaned.list, ["a", "b"]);
    // Ensure immutability
    assert.equal("optional" in input, true);
  });

  it("extractMediaFileIdFromUrl extracts valid /api/media/<id> IDs and rejects traversal or external URLs", () => {
    assert.equal(
      extractMediaFileIdFromUrl("/api/media/abc123def456"),
      "abc123def456"
    );
    assert.equal(
      extractMediaFileIdFromUrl("/api/media/abc123def456?v=1"),
      "abc123def456"
    );
    assert.equal(extractMediaFileIdFromUrl("/api/media/../secret"), null);
    assert.equal(extractMediaFileIdFromUrl("https://evil.com/api/media/abc123def456"), null);
    assert.equal(extractMediaFileIdFromUrl("/api/media/ab"), null);
    assert.equal(extractMediaFileIdFromUrl(""), null);
  });

  it("splitBufferIntoChunks splits large images into <= chunkBytes buffers and reassembles identically", () => {
    const original = Buffer.alloc(1_500_000);
    for (let i = 0; i < original.length; i++) {
      original[i] = i % 251;
    }

    const chunks = splitBufferIntoChunks(original, 650_000);
    assert.equal(chunks.length, 3);
    assert.equal(chunks[0]?.byteLength, 650_000);
    assert.equal(chunks[1]?.byteLength, 650_000);
    assert.equal(chunks[2]?.byteLength, 200_000);

    const reassembled = Buffer.concat(chunks);
    assert.equal(reassembled.equals(original), true);
  });

  it("applyChannelFallbacks provides per-channel SVG fallbacks only for missing channels", () => {
    const customHero: MediaItem = {
      id: "hero-custom-1",
      channel: "hero3d",
      title: "Hero Asli",
      caption: "Foto asli kelas",
      category: "Foto Hero 3D",
      phase: "XII",
      takenAt: "2026-04-01",
      uploaderName: "Admin",
      featured: true,
      status: "approved",
      url: "/api/media/file123456",
      pathname: "hero3d/hero.webp",
      createdAt: "2026-04-01T00:00:00.000Z",
    };

    const result = applyChannelFallbacks([customHero], {
      includeFallbackIfEmpty: true,
    });
    const heroes = result.items.filter((i) => i.channel === "hero3d");
    const galleries = result.items.filter((i) => i.channel === "gallery");

    assert.equal(heroes.length, 1);
    assert.equal(heroes[0]?.id, "hero-custom-1");
    assert.ok(galleries.length >= 1);
  });

  it("mediaItemToMomentRow, mediaItemToWorkRow, and applyYearbookMediaToStudents map cleanly", () => {
    const media: MediaItem = {
      id: "m-1",
      channel: "yearbook",
      title: "Potret Ahmad",
      caption: "ID Card Ahmad",
      category: "ID Card Siswa",
      phase: "XII",
      takenAt: "2026-04-10",
      uploaderName: "Admin",
      studentId: "stu-1",
      studentName: "Ahmad Fauzan",
      featured: true,
      status: "approved",
      url: "/api/media/portrait123456",
      pathname: "yearbook/ahmad.webp",
      createdAt: "2026-04-10T00:00:00.000Z",
    };

    const moment = mediaItemToMomentRow(media);
    assert.equal(moment.image_url, "/api/media/portrait123456");

    const work = mediaItemToWorkRow({ ...media, channel: "karya", tags: ["Next.js"] });
    assert.equal(work.student_id, "stu-1");
    assert.deepEqual(work.tags, ["Next.js"]);

    const students: StudentRow[] = [
      {
        id: "stu-1",
        slug: "ahmad",
        full_name: "Ahmad Fauzan",
        nickname: "Fauzan",
        gender: "L",
        is_active: true,
        show_photo: true,
        photo_url: "",
        bio: "",
        tags: [],
        links: [],
        tone: 1,
        rail_group: "L",
        sort_order: 1,
      },
      {
        id: "stu-2",
        slug: "hidden",
        full_name: "Rahma Dania",
        nickname: "Dania",
        gender: "P",
        is_active: false,
        show_photo: false,
        photo_url: "",
        bio: "",
        tags: [],
        links: [],
        tone: 5,
        rail_group: "moved",
        sort_order: 2,
      },
    ];
    const hiddenMedia: MediaItem = {
      ...media,
      id: "m-2",
      studentId: "stu-2",
      studentName: "Rahma Dania",
    };
    const updated = applyYearbookMediaToStudents(students, [media, hiddenMedia]);
    assert.equal(updated[0]?.photo_url, "/api/media/portrait123456");
    assert.equal(updated[0]?.show_photo, true);
    // Respects show_photo=false privacy choice
    assert.equal(updated[1]?.photo_url, "");
    assert.equal(updated[1]?.show_photo, false);
  });
});
