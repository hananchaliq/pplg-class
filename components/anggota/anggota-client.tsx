"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import {
  MessageSquareHeart,
  Send,
  X,
  CheckCircle2,
  Users,
  Crown,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { type LanyardMember } from "@/components/ui/team-lanyard-rail";
import { FlatIdCardRail } from "@/components/ui/flat-id-card";
import { Adaptive } from "@/components/three/adaptive";
import { PageHeader } from "@/components/ui/page-header";
import { studentToLanyardMember } from "@/lib/domain-logic";
import { SITE_CONTENT } from "@/lib/content";
import {
  useLivePublicData,
  notifyPublicDataUpdated,
} from "@/lib/use-public-data";
import { MonochromeShimmer } from "@/components/ui/motion-primitives";
import { useEditorialToast } from "@/components/ui/editorial-toast";
import type { StudentRow } from "@/lib/types";

const SingleIronRailLanyard = dynamic(
  () =>
    import("@/components/ui/single-iron-rail-lanyard").then(
      (mod) => mod.SingleIronRailLanyard
    ),
  {
    ssr: false,
    loading: () => (
      <div
        data-dynamic-loading="true"
        aria-hidden="true"
        className="flex h-[540px] w-full items-center justify-center rounded-2xl border border-border bg-card p-4"
      >
        <MonochromeShimmer className="h-[420px] w-full max-w-4xl rounded-xl" />
      </div>
    ),
  }
);

type StudentFilter = "family" | "all" | "L" | "P" | "moved";

export function AnggotaClient({
  students: initialStudents,
}: {
  students: StudentRow[];
}) {
  const { data: liveData, refresh } = useLivePublicData({
    students: initialStudents,
  });
  const students = liveData?.students ?? initialStudents;

  const [filter, setFilter] = React.useState<StudentFilter>("family");
  const [activeIndex, setActiveIndex] = React.useState<number | null>(0);
  const [flippedIndex, setFlippedIndex] = React.useState<number | null>(null);
  const [selectedMobileMember, setSelectedMobileMember] =
    React.useState<LanyardMember | null>(null);

  const { toast } = useEditorialToast();
  const [modalStudent, setModalStudent] = React.useState<LanyardMember | null>(
    null
  );

  React.useEffect(() => {
    if (!modalStudent) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalStudent(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalStudent]);

  const [authorName, setAuthorName] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [classCode, setClassCode] = React.useState("XIIPPLG1");
  const [submitting, setSubmitting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const activeStudents = React.useMemo(
    () => students.filter((s) => s.is_active && s.rail_group !== "moved"),
    [students]
  );

  const movedStudents = React.useMemo(
    () => students.filter((s) => !s.is_active || s.rail_group === "moved"),
    [students]
  );

  const maleStudentsCount = React.useMemo(
    () => activeStudents.filter((s) => s.gender === "L").length,
    [activeStudents]
  );

  const femaleStudentsCount = React.useMemo(
    () => activeStudents.filter((s) => s.gender === "P").length,
    [activeStudents]
  );

  const railMembers = React.useMemo(() => {
    const filtered =
      filter === "family"
        ? [...movedStudents, ...activeStudents]
        : filter === "all"
          ? activeStudents
          : filter === "moved"
            ? movedStudents
            : activeStudents.filter((s) => s.gender === filter);
    return filtered.map((s, idx) => studentToLanyardMember(s, idx));
  }, [activeStudents, movedStudents, filter]);

  React.useEffect(() => {
    setActiveIndex(0);
    setFlippedIndex(null);
    setSelectedMobileMember(railMembers[0] ?? null);
  }, [railMembers]);

  const selectedDesktopMember =
    (flippedIndex !== null ? railMembers[flippedIndex] : null) ??
    (activeIndex !== null ? railMembers[activeIndex] : null) ??
    railMembers[0] ??
    null;

  const renderMessageButton = (targetMember: LanyardMember | null) => {
    if (!targetMember) return null;
    return (
      <button
        type="button"
        onClick={() => {
          setModalStudent(targetMember);
          setFeedback(null);
        }}
        className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-2xs transition-opacity hover:opacity-90 whitespace-nowrap sm:w-auto"
      >
        <MessageSquareHeart className="size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">
          Tulis pesan untuk {targetMember.name.split(" ")[0]}
        </span>
      </button>
    );
  };

  const handleSendMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalStudent) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "memory",
          studentId: modalStudent.id,
          authorName,
          message,
          classCode,
          honeypot: "",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const errText = json.error || "Gagal mengirim pesan kenangan.";
        setFeedback({ ok: false, text: errText });
        toast({ title: "Gagal mengirim", description: errText, variant: "error" });
      } else {
        const okText =
          json.message ||
          "Pesan berhasil dikirim dan menunggu persetujuan admin.";
        setFeedback({ ok: true, text: okText });
        toast({ title: "Pesan terkirim", description: okText, variant: "success" });
        setMessage("");
        notifyPublicDataUpdated();
        void refresh();
      }
    } catch {
      const netText = "Jaringan sedang sibuk, silakan coba sesaat lagi.";
      setFeedback({ ok: false, text: netText });
      toast({ title: "Koneksi terputus", description: netText, variant: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const filterTitle =
    filter === "family"
      ? `Keluarga Besar XII PPLG 1 (${students.length} Anggota)`
      : filter === "all"
        ? `Anggota Aktif (${activeStudents.length} Siswa)`
        : filter === "moved"
          ? `Sahabat Istimewa — Pernah Bersama Kita (${movedStudents.length})`
          : filter === "L"
            ? `Barisan Putra (${maleStudentsCount} Siswa)`
            : `Barisan Putri (${femaleStudentsCount} Siswi)`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        context={`Anggota XII PPLG 1 — ${maleStudentsCount} putra, ${femaleStudentsCount} putri`}
        title={`${activeStudents.length} Siswa Aktif & ${movedStudents.length} Sahabat Istimewa`}
        description="Klik kartu untuk membalik profil, tarik kartu pada rel besi 3D untuk ayunan pegas, atau titipkan pesan kenangan langsung."
      >
        <div
          role="tablist"
          aria-label="Filter barisan siswa pada rel besi"
          className="no-scrollbar inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-border bg-secondary/70 p-1 sm:flex-wrap"
        >
          {(
            [
              { id: "family", label: `Semua (${students.length})`, isCrown: true },
              { id: "all", label: `Aktif (${activeStudents.length})`, isCrown: false },
              { id: "L", label: `Putra (${maleStudentsCount})`, isCrown: false },
              { id: "P", label: `Putri (${femaleStudentsCount})`, isCrown: false },
              {
                id: "moved",
                label: `Sahabat Istimewa (${movedStudents.length})`,
                isCrown: true,
              },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? "border-primary/40 bg-card text-primary shadow-2xs"
                    : "border-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground"
                }`}
              >
                {tab.isCrown ? (
                  <Crown className="size-3.5" aria-hidden="true" />
                ) : (
                  <Users className="size-3.5" aria-hidden="true" />
                )}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </PageHeader>

      {filter === "moved" && (
        <div
          data-testid="special-friends-section"
          className="mt-5 flex items-center gap-2.5 rounded-xl border border-primary/30 bg-primary/8 px-4 py-3 text-xs font-medium text-foreground"
        >
          <Crown
            className="size-4 shrink-0 text-[var(--accent-warm)]"
            aria-hidden="true"
          />
          <span>
            Edisi kehormatan untuk {movedStudents.length} sahabat yang pernah
            berjuang bersama sejak Kelas X di MAKN Ende.
          </span>
        </div>
      )}

      {/* Single Iron Rail 3D Lanyard */}
      <div className="mt-6">
        <Adaptive
          simple={
            <FlatIdCardRail
              items={railMembers}
              eyebrow={`Rel Besi Tunggal — ${railMembers.length} Kartu ID`}
              heading={filterTitle}
              caption="Klik kartu untuk balik profil, gunakan panah untuk geser."
              labels={SITE_CONTENT.lanyardLabels}
              onSelectMember={setSelectedMobileMember}
              action={renderMessageButton(
                selectedMobileMember ?? railMembers[0] ?? null
              )}
            />
          }
          hd={
            <SingleIronRailLanyard
              railKey={`single-student-rail-${filter}`}
              items={railMembers}
              eyebrow={`Rel Besi 3D — ${railMembers.length} Kartu ID`}
              heading={filterTitle}
              caption="Klik kartu untuk balik profil, tarik untuk efek pegas, geser untuk jelajah."
              labels={SITE_CONTENT.lanyardLabels}
              active={activeIndex}
              onActiveChange={setActiveIndex}
              flipped={flippedIndex}
              onFlippedChange={setFlippedIndex}
              action={renderMessageButton(selectedDesktopMember)}
            />
          }
        />
      </div>

      {/* Modal Tulis Pesan ke Buku Kenangan */}
      <AnimatePresence>
        {modalStudent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-memory-title"
            className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ scale: 0.97, y: 16 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.97, y: 16 }}
              className="max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl border border-border bg-card p-5 text-card-foreground shadow-xl sm:rounded-2xl sm:p-6"
            >
              <div className="flex items-start justify-between gap-4 border-b border-border pb-3.5">
                <div>
                  <p className="font-mono text-xs font-medium text-primary">
                    Titip Catatan Buku Kenangan
                  </p>
                  <h2
                    id="modal-memory-title"
                    className="mt-1 font-serif text-xl font-bold text-foreground"
                  >
                    Untuk {modalStudent.name}
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Tutup jendela tulis pesan"
                  onClick={() => setModalStudent(null)}
                  className="inline-flex size-10 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleSendMemory} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="mem-author"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Nama atau panggilanmu
                  </label>
                  <input
                    id="mem-author"
                    name="authorName"
                    autoComplete="off"
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="Mis. Fauzan / Sahabat Sebangku…"
                    className="mt-1.5 w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mem-text"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Pesan kenangan
                  </label>
                  <textarea
                    id="mem-text"
                    name="message"
                    required
                    minLength={5}
                    maxLength={500}
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={`Tuliskan kesan, doa, atau momen paling berkesan bersama ${modalStudent.name}…`}
                    className="mt-1.5 w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm leading-relaxed text-foreground focus:border-primary focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mem-code"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Kode kelas XII PPLG 1
                  </label>
                  <input
                    id="mem-code"
                    name="classCode"
                    autoComplete="off"
                    spellCheck={false}
                    type="text"
                    required
                    value={classCode}
                    onChange={(e) => setClassCode(e.target.value)}
                    placeholder="XIIPPLG1…"
                    className="mt-1.5 w-full rounded-lg border border-border bg-background px-3.5 py-2 font-mono text-sm text-foreground focus:border-primary focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Kiriman akan dimoderasi admin terlebih dahulu sebelum tampil di Buku Kenangan.
                  </p>
                </div>

                {feedback && (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
                      feedback.ok
                        ? "border-primary/40 bg-primary/10 text-foreground"
                        : "border-destructive/40 bg-destructive/10 text-foreground"
                    }`}
                  >
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span>{feedback.text}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalStudent(null)}
                    className="min-h-[42px] rounded-lg border border-border bg-background px-4 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <Send className="size-3.5" aria-hidden="true" />
                    <span>
                      {submitting ? "Mengirim…" : "Kirim ke Buku Kenangan"}
                    </span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
