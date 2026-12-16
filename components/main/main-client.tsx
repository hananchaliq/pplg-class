"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { CheckCircle2, RotateCcw, Trophy, Vote } from "lucide-react";
import { SITE_CONTENT } from "@/lib/content";
import { PageHeader } from "@/components/ui/page-header";
import {
  useLivePublicData,
  notifyPublicDataUpdated,
} from "@/lib/use-public-data";
import { MOTION_EASE } from "@/lib/motion-tokens";
import type { PollWithOptions } from "@/lib/types";

const DEVICE_TOKEN_KEY = "xii_pplg1_device_voter_token";

function getOrCreateDeviceToken(): string {
  if (typeof window === "undefined") return "server-token";
  try {
    const existing = window.localStorage.getItem(DEVICE_TOKEN_KEY);
    if (existing && existing.length >= 8) return existing;
    const created = `dev_${Math.random().toString(36).slice(2)}_${Date.now()}`;
    window.localStorage.setItem(DEVICE_TOKEN_KEY, created);
    return created;
  } catch {
    return `fallback_${Date.now()}`;
  }
}

export function MainClient({
  initialPolls,
}: {
  initialPolls: PollWithOptions[];
}) {
  const { data: liveData } = useLivePublicData({ polls: initialPolls });

  const questions = SITE_CONTENT.quizQuestions;
  const [currentQ, setCurrentQ] = React.useState(0);
  const [answers, setAnswers] = React.useState<Record<string, number>>({});
  const [quizFinished, setQuizFinished] = React.useState(false);

  const [polls, setPolls] = React.useState<PollWithOptions[]>(initialPolls);
  const [votedPollIds, setVotedPollIds] = React.useState<
    Record<string, boolean>
  >({});
  const [pollMessage, setPollMessage] = React.useState<string | null>(null);
  const [voting, setVoting] = React.useState(false);

  React.useEffect(() => {
    if (liveData?.polls) {
      setPolls(liveData.polls);
    }
  }, [liveData?.polls]);

  const activeQuestion = questions[currentQ]!;
  const selectedAnswerIdx = answers[activeQuestion.id];

  const totalScore = React.useMemo(() => {
    let correct = 0;
    for (const q of questions) {
      if (answers[q.id] === q.correctIndex) correct++;
    }
    return Math.round((correct / questions.length) * 100);
  }, [answers, questions]);

  const handleSelectOption = (optIdx: number) => {
    setAnswers((prev) => ({ ...prev, [activeQuestion.id]: optIdx }));
  };

  const handleVote = async (pollId: string, optionId: string) => {
    setVoting(true);
    setPollMessage(null);
    try {
      const deviceToken = getOrCreateDeviceToken();
      const res = await fetch("/api/polls/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId, optionId, deviceToken }),
      });
      const json = await res.json();
      if (json.poll) {
        setPolls((prev) =>
          prev.map((p) => (p.id === pollId ? json.poll : p))
        );
      }
      if (!res.ok || !json.ok) {
        setPollMessage(
          json.error || "Perangkat ini sudah memberikan suara sebelumnya."
        );
        setVotedPollIds((prev) => ({ ...prev, [pollId]: true }));
      } else {
        setPollMessage(
          "Suaramu berhasil tercatat. Satu perangkat hanya dapat memilih satu kali."
        );
        setVotedPollIds((prev) => ({ ...prev, [pollId]: true }));
        notifyPublicDataUpdated();
      }
    } catch {
      setPollMessage("Gagal menyimpan suara polling.");
    } finally {
      setVoting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        context="Sudut Nostalgia — XII PPLG 1 MAKN Ende"
        title="Kuis & Polling Kelas"
        description="Uji ingatanmu tentang kisah laboratorium RPL dan pilih momen paling berkesan bersama teman sekelas."
      />

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Kiri: Kuis Seberapa Kenal Kelasmu */}
        <section
          aria-labelledby="quiz-heading"
          className="rounded-2xl border border-border bg-card p-5 shadow-2xs sm:p-7 lg:col-span-6"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border pb-4">
            <div>
              <h2
                id="quiz-heading"
                className="font-serif text-xl font-bold text-foreground"
              >
                Seberapa Kenal Kelasmu?
              </h2>
              <p className="text-xs text-muted-foreground">
                {questions.length} pertanyaan kenangan XII PPLG 1
              </p>
            </div>
            <span className="shrink-0 rounded-lg bg-secondary px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-foreground">
              {currentQ + 1} / {questions.length}
            </span>
          </div>

          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
            <motion.div
              className="h-full origin-left bg-primary"
              animate={{
                scaleX: quizFinished
                  ? 1
                  : (currentQ + 1) / Math.max(1, questions.length),
              }}
              transition={MOTION_EASE.springTactile}
            />
          </div>

          <AnimatePresence mode="wait">
            {!quizFinished ? (
              <motion.div
                key={activeQuestion.id}
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.18, ease: MOTION_EASE.editorial }}
                className="mt-5"
              >
                <p className="font-serif text-lg font-bold leading-snug text-foreground">
                  {activeQuestion.question}
                </p>

                <div className="mt-4 space-y-2.5">
                  {activeQuestion.options.map((opt, idx) => {
                    const chosen = selectedAnswerIdx === idx;
                    const isCorrect = idx === activeQuestion.correctIndex;
                    const showResult = selectedAnswerIdx !== undefined;

                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleSelectOption(idx)}
                        className={`flex min-h-[48px] w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-xs font-medium transition-colors sm:text-sm ${
                          chosen
                            ? isCorrect
                              ? "border-[var(--chart-2)] bg-[var(--chart-2)]/12 font-semibold text-foreground"
                              : "border-destructive bg-destructive/10 font-semibold text-foreground"
                            : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-secondary/60"
                        }`}
                      >
                        <span>{opt}</span>
                        {showResult && isCorrect && (
                          <span className="ml-2 shrink-0 text-xs font-semibold text-[var(--chart-2)]">
                            Tepat
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {selectedAnswerIdx !== undefined && (
                  <p className="mt-4 rounded-xl border border-border bg-secondary/50 p-3.5 text-xs leading-relaxed text-foreground">
                    {activeQuestion.explanation}
                  </p>
                )}

                <div className="mt-6 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={currentQ === 0}
                    onClick={() => setCurrentQ((p) => Math.max(0, p - 1))}
                    className="min-h-[42px] rounded-lg border border-border bg-background px-4 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-40"
                  >
                    Sebelumnya
                  </button>

                  {currentQ < questions.length - 1 ? (
                    <button
                      type="button"
                      disabled={selectedAnswerIdx === undefined}
                      onClick={() =>
                        setCurrentQ((p) =>
                          Math.min(questions.length - 1, p + 1)
                        )
                      }
                      className="min-h-[42px] rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      Berikutnya
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={selectedAnswerIdx === undefined}
                      onClick={() => setQuizFinished(true)}
                      className="min-h-[42px] rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      Lihat Hasil Akhir
                    </button>
                  )}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="quiz-finished"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-6 flex flex-col items-center py-6 text-center"
              >
                <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Trophy className="size-7" aria-hidden="true" />
                </span>
                <p className="mt-4 text-xs font-medium text-muted-foreground">
                  Skor akhir kamu
                </p>
                <p className="mt-1 font-serif text-4xl font-bold tabular-nums text-foreground sm:text-5xl">
                  {totalScore} / 100
                </p>
                <p className="mt-3 max-w-md text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {totalScore >= 80
                    ? "Luar biasa! Kamu benar-benar penghuni sejati laboratorium XII PPLG 1 yang hafal setiap sudut cerita kita."
                    : "Terima kasih sudah ikut bernostalgia! Jelajahi halaman Anggota dan Galeri untuk menyegarkan ingatanmu."}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAnswers({});
                    setCurrentQ(0);
                    setQuizFinished(false);
                  }}
                  className="mt-6 inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-border bg-background px-5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  <span>Mainkan Ulang Kuis</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Kanan: Polling Kelas */}
        <section
          aria-labelledby="poll-heading"
          className="rounded-2xl border border-border bg-card p-5 shadow-2xs sm:p-7 lg:col-span-6"
        >
          {polls.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <span className="flex size-12 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
                <Vote className="size-6" aria-hidden="true" />
              </span>
              <h2
                id="poll-heading"
                className="mt-3 font-serif text-xl font-bold text-foreground"
              >
                Polling Kelas Masih Kosong
              </h2>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
                Belum ada polling aktif di Firebase Firestore. Pengurus kelas
                dapat menambahkan pertanyaan polling melalui Panel Admin.
              </p>
            </div>
          ) : (
            polls.map((poll) => {
              const maxVotes = Math.max(
                1,
                ...poll.options.map((o) => o.votes)
              );
              const alreadyVoted = Boolean(votedPollIds[poll.id]);

              return (
                <div key={poll.id}>
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-4">
                    <div>
                      <h2
                        id="poll-heading"
                        className="font-serif text-xl font-bold text-foreground"
                      >
                        Polling Kelas XII PPLG 1
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Satu perangkat satu suara — tanpa data pribadi
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-secondary px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-foreground">
                      {poll.total_votes} suara
                    </span>
                  </div>

                  <p className="mt-5 font-serif text-lg font-bold text-foreground">
                    {poll.question}
                  </p>

                  <div className="mt-4 space-y-3">
                    {poll.options.map((opt) => {
                      const pct =
                        poll.total_votes > 0
                          ? Math.round((opt.votes / poll.total_votes) * 100)
                          : 0;
                      const ratio = Math.max(0.04, opt.votes / maxVotes);

                      return (
                        <div
                          key={opt.id}
                          className="rounded-xl border border-border bg-background p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <span className="text-sm font-medium text-foreground">
                              {opt.label}
                            </span>
                            <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-primary">
                              {opt.votes} ({pct}%)
                            </span>
                          </div>

                          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                            <motion.div
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: ratio }}
                              transition={MOTION_EASE.springTactile}
                              className="h-full w-full origin-left rounded-full bg-primary"
                            />
                          </div>

                          <div className="mt-3 flex justify-end">
                            <button
                              type="button"
                              disabled={voting || alreadyVoted}
                              onClick={() => handleVote(poll.id, opt.id)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/45 hover:text-primary disabled:opacity-50"
                            >
                              <Vote className="size-3.5" aria-hidden="true" />
                              <span>
                                {alreadyVoted
                                  ? "Sudah Memilih"
                                  : "Pilih Opsi Ini"}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {pollMessage && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mt-4 flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs text-foreground"
                    >
                      <CheckCircle2
                        className="mt-0.5 size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <span>{pollMessage}</span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
