"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ArrowUpRight, BookOpen, Calendar, Users } from "lucide-react";
import { SITE_CONTENT } from "@/lib/content";
import { usePageFlipSound } from "@/lib/page-flip-audio";
import { useLivePublicData } from "@/lib/use-public-data";
import {
  CountUpNumber,
  EditorialLinkButton,
  MonochromeShimmer,
} from "@/components/ui/motion-primitives";
import { navigateWithVanishingPoint } from "@/components/layout/vanishing-page-transition";
import type { MomentRow } from "@/lib/types";

const DynamicPolaroidCamera3D = dynamic(
  () =>
    import("@/components/beranda/polaroid-camera-3d").then(
      (mod) => mod.PolaroidCamera3D
    ),
  {
    ssr: false,
    loading: () => (
      <div
        data-dynamic-loading="true"
        aria-hidden="true"
        className="flex h-[430px] w-full items-center justify-center rounded-2xl border border-border bg-secondary/50 p-4 sm:h-[520px]"
      >
        <MonochromeShimmer className="h-[340px] w-full max-w-[380px] rounded-xl" />
      </div>
    ),
  }
);

export function BerandaClient({
  graduationDate: initialGraduationDate,
  homeroomTeacherName: initialHomeroomTeacherName = "",
  initialMoments = [],
  stats: initialStats,
}: {
  graduationDate: string;
  homeroomTeacherName?: string;
  initialMoments?: MomentRow[];
  stats: {
    activeStudents: number;
    movedStudents: number;
    totalTeachers: number;
    totalMoments: number;
    totalDreams: number;
    totalWorks: number;
    totalMemories?: number;
    totalCapsules?: number;
    totalThanks?: number;
  };
}) {
  const router = useRouter();
  const { data: liveData } = useLivePublicData({ moments: initialMoments });
  const { playPageFlip } = usePageFlipSound();
  const moments = liveData?.moments ?? initialMoments;
  const [daysLeft, setDaysLeft] = React.useState<number | null>(null);

  const graduationDate =
    liveData?.settings?.graduation_date || initialGraduationDate;

  const homeroomTeacherName = React.useMemo(() => {
    if (liveData?.teachers) {
      if (liveData.teachers.length === 0) return "";
      const hr =
        liveData.teachers.find((t) => t.is_homeroom) ?? liveData.teachers[0];
      if (hr?.full_name) return hr.full_name;
    }
    return initialHomeroomTeacherName;
  }, [liveData, initialHomeroomTeacherName]);

  const stats = React.useMemo(() => {
    if (
      !liveData?.students ||
      !liveData.teachers ||
      !liveData.moments ||
      !liveData.dreams ||
      !liveData.works
    ) {
      return initialStats;
    }
    const activeStudents = liveData.students.filter((s) => s.is_active).length;
    const movedStudents = liveData.students.filter((s) => !s.is_active).length;
    return {
      activeStudents,
      movedStudents,
      totalTeachers: liveData.teachers.length,
      totalMoments: liveData.moments.length,
      totalDreams: liveData.dreams.length,
      totalWorks: liveData.works.length,
      totalMemories: liveData.memoryEntries?.length ?? 0,
      totalCapsules: liveData.timeCapsules?.length ?? 0,
      totalThanks: liveData.thanksList?.length ?? 0,
    };
  }, [liveData, initialStats]);

  const directoryItems = React.useMemo(() => {
    return SITE_CONTENT.mapCards.map((card) => {
      if (card.href === "/anggota") {
        return {
          ...card,
          subtitle: `${stats.activeStudents} siswa aktif & ${stats.movedStudents} sahabat istimewa`,
          description:
            "Kartu identitas pada rel besi 3D lengkap dengan profil dan pesan kenangan.",
        };
      }
      if (card.href === "/guru") {
        return {
          ...card,
          subtitle: homeroomTeacherName
            ? `${homeroomTeacherName} & ${stats.totalTeachers} pendidik`
            : `${stats.totalTeachers} pendidik MAKN Ende`,
          description:
            "Apresiasi untuk wali kelas serta guru kejuruan, agama, dan akademik.",
        };
      }
      if (card.href === "/galeri") {
        return {
          ...card,
          subtitle: `${stats.totalMoments} dokumentasi Kelas X–XII`,
          description:
            "Jelajahi jemuran Polaroid 3D interaktif atau baca edisi koran kenangan kelas.",
        };
      }
      if (card.href === "/dream-board") {
        return {
          ...card,
          subtitle: `${stats.totalDreams} catatan cita-cita`,
          description:
            "Papan cita-cita 3D interaktif tempat menulis harapan dan mengirim doa sahabat.",
        };
      }
      if (card.href === "/kenangan") {
        return {
          ...card,
          subtitle: "Buku 3D, Kapsul Waktu & Wall of Thanks",
          description:
            "Balik lembar buku kenangan 3D, segel surat masa depan, dan papan terima kasih.",
        };
      }
      if (card.href === "/karya") {
        return {
          ...card,
          subtitle: `${stats.totalWorks} proyek & peta keahlian`,
          description:
            "Etalase aplikasi web, mobile, gim, dan sebaran keahlian kelas XII PPLG 1.",
        };
      }
      return card;
    });
  }, [stats, homeroomTeacherName]);

  React.useEffect(() => {
    const target = new Date(
      graduationDate || SITE_CONTENT.school.defaultGraduationDate
    ).getTime();
    const diff = Math.ceil((target - Date.now()) / (1000 * 60 * 60 * 24));
    setDaysLeft(diff);
  }, [graduationDate]);

  const handleNavigate = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetHref: string
  ) => {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    ) {
      return;
    }
    e.preventDefault();
    playPageFlip();
    navigateWithVanishingPoint(targetHref, router);
  };

  const totalFamily = stats.activeStudents + stats.movedStudents;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      {/* HERO: Editorial Typography + 3D Polaroid Camera Stage */}
      <section
        aria-labelledby="hero-title"
        className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10"
      >
        <div className="flex flex-col items-start lg:col-span-5">
          <p className="inline-flex items-center gap-2 font-mono text-xs font-medium text-primary">
            <span
              aria-hidden="true"
              className="inline-block size-1.5 rounded-full bg-primary"
            />
            <span>
              {SITE_CONTENT.school.shortSchool} — Angkatan{" "}
              {SITE_CONTENT.school.cohortYears}
            </span>
          </p>

          <h1
            id="hero-title"
            className="mt-3 font-serif text-4xl font-bold leading-[1.05] tracking-tight text-foreground sm:text-5xl lg:text-[3.5rem]"
          >
            {SITE_CONTENT.hero.title}
          </h1>

          <p className="mt-2.5 font-serif text-lg italic text-muted-foreground">
            {SITE_CONTENT.hero.subtitle}
          </p>

          {homeroomTeacherName &&
          homeroomTeacherName.toLowerCase() !== "belum ditentukan" ? (
            <p className="mt-2 font-sans text-xs font-medium text-muted-foreground">
              Wali kelas pembimbing:{" "}
              <span className="font-semibold text-foreground">
                {homeroomTeacherName}
              </span>
            </p>
          ) : null}

          <p className="mt-3 max-w-prose font-sans text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
            {SITE_CONTENT.school.tagline}
          </p>

          {/* Single Unified Countdown & Class Snapshot Panel (30% Secondary Surface) */}
          <div className="mt-6 w-full rounded-2xl border border-border bg-card p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 text-foreground">
                <Calendar className="size-3.5 text-primary" aria-hidden="true" />
                <span>{SITE_CONTENT.hero.countdownLabel}</span>
              </span>
              <span className="font-mono text-[11px] font-semibold text-primary">
                2024–2027
              </span>
            </div>

            <div className="mt-3 border-b border-border pb-4">
              {daysLeft === null ? (
                <p className="font-serif text-lg font-semibold text-foreground">
                  Menghitung hari kebersamaan…
                </p>
              ) : daysLeft > 0 ? (
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-4xl font-bold tracking-tight text-primary sm:text-5xl">
                    <CountUpNumber value={daysLeft} />
                  </span>
                  <p className="text-xs leading-snug text-muted-foreground">
                    <span className="block font-semibold text-foreground">
                      {SITE_CONTENT.hero.countdownSuffix}
                    </span>
                    <span>Menuju pelepasan kelas XII PPLG 1</span>
                  </p>
                </div>
              ) : (
                <p className="font-serif text-lg font-bold text-foreground">
                  {SITE_CONTENT.hero.countdownPassed}
                </p>
              )}
            </div>

            <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-secondary/70 px-2 py-2.5">
                <dt className="text-[11px] font-medium text-muted-foreground">
                  Anggota
                </dt>
                <dd className="mt-0.5 font-mono text-lg font-bold text-foreground">
                  <CountUpNumber value={totalFamily} />
                </dd>
              </div>
              <div className="rounded-xl bg-secondary/70 px-2 py-2.5">
                <dt className="text-[11px] font-medium text-muted-foreground">
                  Guru
                </dt>
                <dd className="mt-0.5 font-mono text-lg font-bold text-foreground">
                  <CountUpNumber value={stats.totalTeachers} />
                </dd>
              </div>
              <div className="rounded-xl bg-secondary/70 px-2 py-2.5">
                <dt className="text-[11px] font-medium text-muted-foreground">
                  Foto
                </dt>
                <dd className="mt-0.5 font-mono text-lg font-bold text-foreground">
                  <CountUpNumber value={stats.totalMoments} />
                </dd>
              </div>
              <div className="rounded-xl bg-primary/10 px-2 py-2.5">
                <dt className="text-[11px] font-medium text-primary">
                  Karya
                </dt>
                <dd className="mt-0.5 font-mono text-lg font-bold text-primary">
                  <CountUpNumber value={stats.totalWorks} />
                </dd>
              </div>
            </dl>
          </div>

          {/* Primary & Secondary Actions (10% Accent + 30% Surface) */}
          <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-3">
            <EditorialLinkButton
              href="/kenangan"
              variant="primary"
              onClick={(e) => handleNavigate(e, "/kenangan")}
              className="w-full sm:w-auto"
            >
              <BookOpen className="size-4 shrink-0" aria-hidden="true" />
              <span>{SITE_CONTENT.hero.ctaPrimary}</span>
            </EditorialLinkButton>

            <EditorialLinkButton
              href="/anggota"
              variant="secondary"
              onClick={(e) => handleNavigate(e, "/anggota")}
              className="w-full sm:w-auto"
            >
              <Users className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{SITE_CONTENT.hero.ctaSecondary}</span>
            </EditorialLinkButton>
          </div>
        </div>

        {/* Right Column: Hero 3D Polaroid Camera Stage */}
        <div className="overflow-visible lg:col-span-7">
          <div className="rounded-2xl border border-border bg-secondary/45 p-3 sm:p-4">
            <DynamicPolaroidCamera3D moments={moments} />
          </div>
        </div>
      </section>

      {/* DIRECTORY: Six Archival Spaces (Clean Scannable Grid, Zero Decorative Slop) */}
      <section aria-labelledby="map-heading" className="mt-14 sm:mt-16">
        <div className="flex flex-col justify-between gap-3 border-b border-border pb-5 sm:flex-row sm:items-end">
          <div>
            <h2
              id="map-heading"
              className="font-serif text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
            >
              Enam Sudut Arsip Kelas
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Pilih ruang interaktif untuk menelusuri profil, galeri 3D, papan cita-cita, hingga buku kenangan.
            </p>
          </div>
          <p className="max-w-sm text-xs leading-relaxed text-muted-foreground sm:text-right">
            {SITE_CONTENT.school.subTagline}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {directoryItems.map((card) => (
            <a
              key={card.href}
              href={card.href}
              onClick={(e) => handleNavigate(e, card.href)}
              className="group flex h-full flex-col justify-between rounded-2xl border border-border bg-card p-5 transition-colors duration-200 hover:border-primary/50 hover:bg-secondary/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[11px] font-medium text-primary">
                      {card.meta}
                    </p>
                    <h3 className="mt-1 font-serif text-xl font-bold tracking-tight text-foreground">
                      {card.title}
                    </h3>
                  </div>
                  <span
                    aria-hidden="true"
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground"
                  >
                    <ArrowUpRight className="size-4" />
                  </span>
                </div>

                <p className="mt-2 text-xs font-medium text-foreground/80">
                  {card.subtitle}
                </p>
              </div>

              <p className="mt-4 border-t border-border/70 pt-3 text-xs leading-relaxed text-muted-foreground">
                {card.description}
              </p>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
