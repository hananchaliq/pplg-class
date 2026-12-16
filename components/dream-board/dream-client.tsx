"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "motion/react";
import { Send, X, CheckCircle2, Pin } from "lucide-react";
import type { ExtendedStudentRecord } from "@/components/dream-board/dream-board-section";
import { MonochromeShimmer } from "@/components/ui/motion-primitives";
import {
  mapToExtendedStudentRecords,
  DREAM_PAPER_PALETTE,
} from "@/lib/class-data";
import {
  useLivePublicData,
  notifyPublicDataUpdated,
} from "@/lib/use-public-data";
import { MOTION_EASE } from "@/lib/motion-tokens";
import { useEditorialToast } from "@/components/ui/editorial-toast";
import type { DreamRow, StudentRow } from "@/lib/types";

const DreamBoardSection = dynamic(
  () =>
    import("@/components/dream-board/dream-board-section").then(
      (mod) => mod.DreamBoardSection
    ),
  {
    ssr: false,
    loading: () => (
      <div
        data-dynamic-loading="true"
        aria-hidden="true"
        className="mx-auto max-w-7xl px-4 py-8 sm:px-6"
      >
        <MonochromeShimmer className="h-[580px] w-full rounded-3xl" />
      </div>
    ),
  }
);

export function DreamBoardClient({
  dreams: initialDreams,
  students: initialStudents,
}: {
  dreams: DreamRow[];
  students: StudentRow[];
}) {
  const { data: liveData, refresh } = useLivePublicData({
    dreams: initialDreams,
    students: initialStudents,
  });
  const dreams = liveData?.dreams ?? initialDreams;
  const students = liveData?.students ?? initialStudents;

  const extendedStudents = React.useMemo(
    () => mapToExtendedStudentRecords(students, dreams),
    [students, dreams]
  );

  const { toast } = useEditorialToast();

  // State Modal Kirim Semangat (Cheer)
  const [cheerTargetDream, setCheerTargetDream] =
    React.useState<DreamRow | null>(null);
  const [cheerAuthor, setCheerAuthor] = React.useState("");
  const [cheerMessage, setCheerMessage] = React.useState("");
  const [cheerCode, setCheerCode] = React.useState("XIIPPLG1");
  const [cheerSubmitting, setCheerSubmitting] = React.useState(false);
  const [cheerFeedback, setCheerFeedback] = React.useState<string | null>(null);

  // State Modal Tempel / Perbarui Cita-Cita Siswa
  const [newDreamOpen, setNewDreamOpen] = React.useState(false);
  const [dreamStudentId, setDreamStudentId] = React.useState(
    students.find((s) => s.is_active)?.id ?? ""
  );
  const [dreamText, setDreamText] = React.useState("");
  const [dreamReason, setDreamReason] = React.useState("");
  const [dreamColor, setDreamColor] = React.useState(
    DREAM_PAPER_PALETTE[0]?.hex ?? "#FFF7D6"
  );
  const [dreamCode, setDreamCode] = React.useState("XIIPPLG1");
  const [dreamSubmitting, setDreamSubmitting] = React.useState(false);
  const [dreamFeedback, setDreamFeedback] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!cheerTargetDream && !newDreamOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCheerTargetDream(null);
        setNewDreamOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cheerTargetDream, newDreamOpen]);

  const handleOpenCheerForStudent = React.useCallback(
    (st: ExtendedStudentRecord) => {
      const matched =
        dreams.find(
          (d) => d.id === st.dream_id || d.student_id === st.id
        ) ?? {
          id: st.dream_id || st.id,
          student_id: st.id,
          student_name: st.name,
          student_nickname: st.nickname || st.name.split(" ")[0] || "Sahabat",
          dream: st.dream_title,
          reason: st.dream_reason,
          paper_color: st.dream_paper_color || "#FFF7D6",
          status: "approved" as const,
          cheers: [],
        };
      setCheerTargetDream(matched);
      setCheerFeedback(null);
    },
    [dreams]
  );

  const handleSendCheer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cheerTargetDream) return;
    setCheerSubmitting(true);
    setCheerFeedback(null);
    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "dream_cheer",
          dreamId: cheerTargetDream.id,
          authorName: cheerAuthor,
          message: cheerMessage,
          classCode: cheerCode,
          honeypot: "",
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        error?: string;
      } | null;
      const ok = Boolean(res.ok && json?.ok);
      const msg = ok
        ? json?.message || "Pesan semangat berhasil dikirim."
        : json?.error || `Gagal mengirim pesan semangat (HTTP ${res.status}).`;
      setCheerFeedback(msg);
      toast({
        title: ok ? "Doa ditempel" : "Gagal mengirim",
        description: msg,
        variant: ok ? "success" : "error",
      });
      if (ok) {
        setCheerMessage("");
        notifyPublicDataUpdated();
        void refresh();
      }
    } catch {
      const errMsg = "Gagal menghubungi server.";
      setCheerFeedback(errMsg);
      toast({ title: "Koneksi terputus", description: errMsg, variant: "error" });
    } finally {
      setCheerSubmitting(false);
    }
  };

  const handleSendDream = async (e: React.FormEvent) => {
    e.preventDefault();
    setDreamSubmitting(true);
    setDreamFeedback(null);
    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "dream",
          studentId: dreamStudentId,
          dream: dreamText,
          reason: dreamReason,
          paperColor: dreamColor,
          classCode: dreamCode,
          honeypot: "",
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        error?: string;
      } | null;
      const ok = Boolean(res.ok && json?.ok);
      const msg = ok
        ? json?.message || "Catatan cita-cita berhasil dikirim."
        : json?.error || `Gagal mengirim catatan cita-cita (HTTP ${res.status}).`;
      setDreamFeedback(msg);
      toast({
        title: ok ? "Cita-cita terkirim" : "Gagal mengirim",
        description: msg,
        variant: ok ? "success" : "error",
      });
      if (ok) {
        setDreamText("");
        setDreamReason("");
        notifyPublicDataUpdated();
        void refresh();
      }
    } catch {
      const errMsg = "Gagal menghubungi server.";
      setDreamFeedback(errMsg);
      toast({ title: "Koneksi terputus", description: errMsg, variant: "error" });
    } finally {
      setDreamSubmitting(false);
    }
  };

  return (
    <div className="pb-10">
      <DreamBoardSection
        students={extendedStudents}
        onOpenCheerModal={handleOpenCheerForStudent}
        onOpenSubmitDreamModal={() => {
          setNewDreamOpen(true);
          setDreamFeedback(null);
        }}
      />

      {/* Modal Lembar Doa & Semangat untuk Sahabat (Bersih, Rapi, Bergaya Kertas Catatan Tulis) */}
      <AnimatePresence>
        {cheerTargetDream && (
          <motion.div
            key="dream-cheer-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dream-cheer-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          >
            <motion.div
              key={cheerTargetDream.id}
              initial={{ opacity: 0, y: 22, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={MOTION_EASE.springSheet}
              style={{
                borderTopColor: cheerTargetDream.paper_color || "#5C5A54",
              }}
              className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border border-t-[6px] bg-card p-5 text-card-foreground shadow-2xl sm:rounded-2xl sm:p-6"
            >
              <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
                <div>
                  <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Lembar Doa &amp; Semangat Sahabat UNO
                  </p>
                  <h2
                    id="dream-cheer-title"
                    className="mt-0.5 font-serif text-xl sm:text-2xl font-bold text-foreground"
                  >
                    Untuk {cheerTargetDream.student_name}
                  </h2>
                  <p className="mt-1 font-hand text-lg sm:text-xl font-bold text-foreground/85">
                    &ldquo;{cheerTargetDream.dream}&rdquo;
                  </p>
                </div>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.92 }}
                  aria-label="Tutup lembar doa"
                  onClick={() => setCheerTargetDream(null)}
                  className="inline-flex size-9 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" />
                </motion.button>
              </div>

              <div className="mt-4 max-h-52 space-y-2.5 overflow-y-auto pr-1">
                {cheerTargetDream.cheers && cheerTargetDream.cheers.length > 0 ? (
                  cheerTargetDream.cheers.map((c, idx) => (
                    <motion.div
                      key={c.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.22, delay: Math.min(idx * 0.04, 0.25) }}
                      className="border-b border-dashed border-border pb-2.5 last:border-b-0"
                    >
                      <p className="font-sans text-sm leading-relaxed text-foreground">
                        &ldquo;{c.message}&rdquo;
                      </p>
                      <p className="mt-0.5 text-right font-serif text-xs font-bold text-foreground">
                        ~ {c.author_name}
                      </p>
                    </motion.div>
                  ))
                ) : (
                  <p className="py-2 font-sans text-xs sm:text-sm italic leading-relaxed text-muted-foreground">
                    Belum ada catatan doa di lembar ini. Tuliskan doa pertamamu di bawah!
                  </p>
                )}
              </div>

            <form
              onSubmit={handleSendCheer}
              className="mt-4 space-y-3.5 border-t border-border pt-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ch-author"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Nama Kamu
                  </label>
                  <input
                    id="ch-author"
                    type="text"
                    required
                    value={cheerAuthor}
                    onChange={(e) => setCheerAuthor(e.target.value)}
                    placeholder="Mis. Rizky"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ch-code"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Kode Kelas
                  </label>
                  <input
                    id="ch-code"
                    type="text"
                    required
                    value={cheerCode}
                    onChange={(e) => setCheerCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="ch-msg"
                  className="block text-xs font-semibold text-foreground"
                >
                  Tulisan Doa &amp; Semangat
                </label>
                <textarea
                  id="ch-msg"
                  required
                  minLength={3}
                  maxLength={280}
                  rows={2}
                  value={cheerMessage}
                  onChange={(e) => setCheerMessage(e.target.value)}
                  placeholder="Bismillah, semoga tercapai ya..."
                  className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 font-sans text-sm leading-relaxed text-foreground"
                />
              </div>

              {cheerFeedback && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-border bg-muted p-2.5 text-xs text-foreground"
                >
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{cheerFeedback}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCheerTargetDream(null)}
                  className="min-h-[40px] rounded-lg border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"
                >
                  Tutup
                </button>
                <motion.button
                  type="submit"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  disabled={cheerSubmitting}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  <Send className="size-3.5" />
                  <span>
                    {cheerSubmitting ? "Mengirim..." : "Tempel Doa"}
                  </span>
                </motion.button>
              </div>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Tulis Kertas Cita-Cita Siswa (Rapi & Bersih Tanpa Ornamen AI) */}
      <AnimatePresence>
        {newDreamOpen && (
          <motion.div
            key="new-dream-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-dream-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 22, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={MOTION_EASE.springSheet}
              style={{ borderTopColor: dreamColor }}
              className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border border-t-[6px] bg-card p-5 text-card-foreground shadow-2xl sm:rounded-xl sm:p-6"
            >
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Lembar Catatan Papan Cita-Cita UNO
                </p>
                <h2
                  id="new-dream-title"
                  className="mt-0.5 font-serif text-xl sm:text-2xl font-bold text-foreground"
                >
                  Tulis &amp; Tempel Cita-Cita
                </h2>
              </div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.92 }}
                aria-label="Tutup form cita-cita"
                onClick={() => setNewDreamOpen(false)}
                className="inline-flex size-9 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" />
              </motion.button>
            </div>

            <form onSubmit={handleSendDream} className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="dr-stu"
                  className="block text-xs font-semibold text-foreground"
                >
                  Nama Siswa
                </label>
                <select
                  id="dr-stu"
                  value={dreamStudentId}
                  onChange={(e) => setDreamStudentId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  {students
                    .filter((s) => s.is_active)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="dr-text"
                  className="block text-xs font-semibold text-foreground"
                >
                  Cita-Cita Kamu (Ditampilkan di Papan Cita-Cita)
                </label>
                <input
                  id="dr-text"
                  type="text"
                  required
                  minLength={4}
                  maxLength={180}
                  value={dreamText}
                  onChange={(e) => setDreamText(e.target.value)}
                  placeholder="Mis. Menjadi Software Architect & Dosen di NTT"
                  className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 font-sans text-sm font-semibold text-foreground"
                />
              </div>

              <div>
                <label
                  htmlFor="dr-reason"
                  className="block text-xs font-semibold text-foreground"
                >
                  Alasan &amp; Harapan di Balik Mimpi Ini
                </label>
                <textarea
                  id="dr-reason"
                  required
                  minLength={4}
                  maxLength={320}
                  rows={3}
                  value={dreamReason}
                  onChange={(e) => setDreamReason(e.target.value)}
                  placeholder="Ceritakan alasan di balik mimpimu..."
                  className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 font-sans text-sm leading-relaxed text-foreground"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="dr-col"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Warna Kertas Catatan
                  </label>
                  <select
                    id="dr-col"
                    value={dreamColor}
                    onChange={(e) => setDreamColor(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    {DREAM_PAPER_PALETTE.map((p) => (
                      <option key={p.hex} value={p.hex}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="dr-code"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Kode Kelas
                  </label>
                  <input
                    id="dr-code"
                    type="text"
                    required
                    value={dreamCode}
                    onChange={(e) => setDreamCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                  />
                </div>
              </div>

              {dreamFeedback && (
                <p
                  role="status"
                  className="rounded-lg border border-border bg-muted p-2.5 text-xs text-foreground"
                >
                  {dreamFeedback}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setNewDreamOpen(false)}
                  className="min-h-[40px] rounded-lg border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"
                >
                  Batal
                </button>
                <motion.button
                  type="submit"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  disabled={dreamSubmitting}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  <Pin className="size-4" />
                  <span>
                    {dreamSubmitting ? "Menempel..." : "Tempel ke Papan"}
                  </span>
                </motion.button>
              </div>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
