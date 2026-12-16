import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeText,
  studentToLanyardMember,
  teacherToLanyardMember,
  chunkIntoRails,
  maskTimeCapsuleForPublic,
  computeClassSkillMap,
  verifyClassCode,
  SubmitPayloadSchema,
} from "./domain-logic.ts";
import { isSafeHttpUrl, sanitizeSafeUrl } from "./url-safety.ts";
import { COLLECTIONS } from "./firebase.ts";
import type { StudentRow, TeacherRow, WorkRow } from "./types.ts";

describe("Domain Logic — XII PPLG 1 MAKN Ende", () => {
  it("sanitizeText strips HTML tags while preserving quotes and decoding &quot;", () => {
    const raw = `  <script>alert("xss")</script> & 'teman' &quot;BORN TO WIN&quot;  `;
    const cleaned = sanitizeText(raw);
    assert.equal(
      cleaned,
      `alert("xss") & 'teman' "BORN TO WIN"`
    );
  });

  it("studentToLanyardMember respects show_photo=false and is_active=false", () => {
    const movedStudent: StudentRow = {
      id: "student-moved-2",
      slug: "aisyah-moved",
      full_name: "Aisyah Maharani Putri",
      nickname: "Aisyah",
      gender: "P",
      is_active: false,
      show_photo: false,
      photo_url: "https://example.com/photo.jpg",
      bio: "Pernah duduk di bangku baris kedua.",
      tags: ["UI/UX"],
      links: [],
      tone: 5,
      rail_group: "moved",
      sort_order: 24,
    };

    const mapped = studentToLanyardMember(movedStudent, 0);
    assert.equal(mapped.image, "");
    assert.equal(mapped.tone, 5);
    assert.equal(mapped.team, "✦ SAHABAT ISTIMEWA SELAMANYA");
    assert.equal(mapped.role, "Sahabat yang pernah di sini");
  });

  it("teacherToLanyardMember assigns distinct group tones and homeroom badge", () => {
    const wali: TeacherRow = {
      id: "teacher-wali",
      full_name: "Ustadz Ahmad Fauzi, S.Kom.",
      title: "Wali Kelas XII PPLG 1",
      grp: "kejuruan",
      is_homeroom: true,
      photo_url: "",
      message: "Semoga sukses selalu.",
      tone: 3,
      sort_order: 1,
    };

    const mapped = teacherToLanyardMember(wali);
    assert.equal(mapped.tone, 3);
    assert.equal(mapped.team, "Wali Kelas XII PPLG 1");
    assert.ok(mapped.image && mapped.image.startsWith("data:image/svg+xml;utf8,"));
  });

  it("chunkIntoRails enforces maximum 8 cards per rail", () => {
    const items = Array.from({ length: 17 }, (_, i) => i + 1);
    const rails = chunkIntoRails(items, 8);
    assert.equal(rails.length, 3);
    assert.equal(rails[0]?.length, 8);
    assert.equal(rails[1]?.length, 8);
    assert.equal(rails[2]?.length, 1);

    // Even if someone passes maxPerRail > 8, it clamps to 8
    const clampedRails = chunkIntoRails(items, 12);
    assert.equal(clampedRails[0]?.length, 8);
  });

  it("maskTimeCapsuleForPublic hides message on server before unlock_at and reveals after unlock_at", () => {
    const nowMs = new Date("2026-01-10T00:00:00Z").getTime();

    const locked = maskTimeCapsuleForPublic(
      {
        id: "tc-locked",
        author_name: "Rizky",
        recipient_label: "Untuk 2028",
        message: "Rahasia masa depan tidak boleh bocor!",
        unlock_at: "2028-05-15T00:00:00Z",
        status: "approved",
      },
      nowMs
    );
    assert.equal(locked.is_unlocked, false);
    assert.equal(locked.message, null);

    const unlocked = maskTimeCapsuleForPublic(
      {
        id: "tc-unlocked",
        author_name: "Wali Kelas",
        recipient_label: "Hari Ini",
        message: "Selamat berjuang di semester akhir!",
        unlock_at: "2025-07-01T00:00:00Z",
        unlock_at_check: undefined,
        status: "approved",
      } as never,
      nowMs
    );
    assert.equal(unlocked.is_unlocked, true);
    assert.equal(unlocked.message, "Selamat berjuang di semester akhir!");
  });

  it("computeClassSkillMap aggregates active student tags and approved work tags", () => {
    const students: StudentRow[] = [
      {
        id: "s1",
        slug: "s1",
        full_name: "Ahmad",
        nickname: "Ahmad",
        gender: "L",
        is_active: true,
        show_photo: true,
        photo_url: "",
        bio: "",
        tags: ["Next.js", "TypeScript"],
        links: [],
        tone: 1,
        rail_group: "L",
        sort_order: 1,
      },
      {
        id: "s2",
        slug: "s2",
        full_name: "Siti",
        nickname: "Siti",
        gender: "P",
        is_active: false, // Inactive student should not inflate active skill map
        show_photo: true,
        photo_url: "",
        bio: "",
        tags: ["Rust"],
        links: [],
        tone: 5,
        rail_group: "moved",
        sort_order: 2,
      },
    ];

    const works: WorkRow[] = [
      {
        id: "w1",
        student_id: "s1",
        title: "SIAKAD",
        description: "Aplikasi madrasah",
        tags: ["Next.js", "Supabase"],
        image_url: "",
        demo_url: "",
        repo_url: "",
        status: "approved",
      },
    ];

    const map = computeClassSkillMap(students, works);
    const nextSkill = map.find((n) => n.skill === "Next.js");
    assert.ok(nextSkill);
    assert.equal(nextSkill.studentCount, 1);
    assert.equal(nextSkill.workCount, 1);
    assert.equal(nextSkill.totalWeight, 2);

    const rustSkill = map.find((n) => n.skill === "Rust");
    assert.equal(rustSkill, undefined);
  });

  it("verifyClassCode and SubmitPayloadSchema validate submissions properly", () => {
    assert.equal(verifyClassCode("xiipplg1", "XIIPPLG1"), true);
    assert.equal(verifyClassCode("SALAH", "XIIPPLG1"), false);
    assert.equal(verifyClassCode("XIIPPLG1", "CUSTOMONLY"), false);
    assert.equal(verifyClassCode("   "), false);

    const prevPasscode = process.env.CLASS_PASSCODE;
    const prevSecret = process.env.CLASS_SECRET_CODE;
    try {
      process.env.CLASS_PASSCODE = "CUSTOMCODE2026";
      delete process.env.CLASS_SECRET_CODE;
      assert.equal(verifyClassCode("customcode2026"), true);
      assert.equal(verifyClassCode("  CUSTOMCODE2026  "), true);
      assert.equal(verifyClassCode("XIIPPLG1"), true);
      assert.equal(verifyClassCode("xiipplg1"), true);
      assert.equal(verifyClassCode("SALAH"), false);
    } finally {
      if (prevPasscode === undefined) delete process.env.CLASS_PASSCODE;
      else process.env.CLASS_PASSCODE = prevPasscode;
      if (prevSecret === undefined) delete process.env.CLASS_SECRET_CODE;
      else process.env.CLASS_SECRET_CODE = prevSecret;
    }

    const validMemory = SubmitPayloadSchema.safeParse({
      type: "memory",
      classCode: "XIIPPLG1",
      honeypot: "",
      studentId: "student-1",
      authorName: "Nabila",
      message: "Semoga sukses selalu kawan seperjuangan!",
    });
    assert.equal(validMemory.success, true);

    const botFilledHoneypot = SubmitPayloadSchema.safeParse({
      type: "memory",
      classCode: "XIIPPLG1",
      honeypot: "spam-bot",
      studentId: "student-1",
      authorName: "Bot",
      message: "Spam link",
    });
    assert.equal(botFilledHoneypot.success, false);
  });

  it("COLLECTIONS defines all canonical Firebase Firestore collections for pplg-unox", () => {
    assert.equal(COLLECTIONS.students, "students");
    assert.equal(COLLECTIONS.teachers, "teachers");
    assert.equal(COLLECTIONS.mediaItems, "media_items");
    assert.equal(COLLECTIONS.mediaFiles, "media_files");
    assert.equal(COLLECTIONS.dreams, "dreams");
    assert.equal(COLLECTIONS.dreamCheers, "dream_cheers");
    assert.equal(COLLECTIONS.memoryEntries, "memory_entries");
    assert.equal(COLLECTIONS.timeCapsules, "time_capsules");
    assert.equal(COLLECTIONS.thanks, "thanks");
    assert.equal(COLLECTIONS.works, "works");
    assert.equal(COLLECTIONS.polls, "polls");
    assert.equal(COLLECTIONS.pollVotes, "poll_votes");
    assert.equal(COLLECTIONS.siteSettings, "site_settings");
    assert.equal(COLLECTIONS.system, "system");
  });

  it("isSafeHttpUrl and sanitizeSafeUrl block javascript/vbscript/data XSS schemes", () => {
    assert.equal(isSafeHttpUrl("https://pplg.uno/demo"), true);
    assert.equal(isSafeHttpUrl("http://localhost:3000"), true);
    assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
    assert.equal(isSafeHttpUrl("vbscript:msgbox(1)"), false);
    assert.equal(isSafeHttpUrl("data:text/html,<script>alert(1)</script>"), false);

    assert.equal(sanitizeSafeUrl("javascript:alert(1)"), "");
    assert.equal(sanitizeSafeUrl("  https://github.com/pplg1  "), "https://github.com/pplg1");
    assert.equal(sanitizeSafeUrl("/api/moment-illustration?seed=1", { allowRelative: true }), "/api/moment-illustration?seed=1");
    assert.equal(sanitizeSafeUrl("//evil.com/phish", { allowRelative: true }), "");
  });

  it("SubmitPayloadSchema rejects javascript: URLs in work demoUrl and repoUrl", () => {
    const xssWork = SubmitPayloadSchema.safeParse({
      type: "work",
      classCode: "XIIPPLG1",
      honeypot: "",
      studentId: "student-1",
      title: "Aplikasi Uji Keamanan",
      description: "Deskripsi proyek valid lebih dari 10 karakter.",
      tags: ["Next.js"],
      demoUrl: "javascript:alert(document.cookie)",
      repoUrl: "https://github.com/example/repo",
    });
    assert.equal(xssWork.success, false);

    const safeWork = SubmitPayloadSchema.safeParse({
      type: "work",
      classCode: "XIIPPLG1",
      honeypot: "",
      studentId: "student-1",
      title: "Aplikasi Aman",
      description: "Deskripsi proyek valid lebih dari 10 karakter.",
      tags: ["Next.js"],
      demoUrl: "https://demo.example.com",
      repoUrl: "https://github.com/example/repo",
    });
    assert.equal(safeWork.success, true);
  });
});
