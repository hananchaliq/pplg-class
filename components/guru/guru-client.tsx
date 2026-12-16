"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { HeartHandshake, GraduationCap } from "lucide-react";
import { FlatIdCardRail } from "@/components/ui/flat-id-card";
import { Adaptive } from "@/components/three/adaptive";
import { PageHeader } from "@/components/ui/page-header";
import { teacherToLanyardMember } from "@/lib/domain-logic";
import { SITE_CONTENT } from "@/lib/content";
import { useLivePublicData } from "@/lib/use-public-data";
import { MonochromeShimmer } from "@/components/ui/motion-primitives";
import type { TeacherGroup, TeacherRow } from "@/lib/types";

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

export function GuruClient({
  teachers: initialTeachers,
}: {
  teachers: TeacherRow[];
}) {
  const { data: liveData } = useLivePublicData({ teachers: initialTeachers });
  const teachers = liveData?.teachers ?? initialTeachers;

  const [activeGroup, setActiveGroup] = React.useState<TeacherGroup | "all">(
    "kejuruan"
  );

  const homeroomTeacher = React.useMemo(
    () => teachers.find((t) => t.is_homeroom) ?? teachers[0] ?? null,
    [teachers]
  );

  const homeroomCard = React.useMemo(
    () => (homeroomTeacher ? teacherToLanyardMember(homeroomTeacher) : null),
    [homeroomTeacher]
  );

  const groupTabs = React.useMemo<
    Array<{ id: TeacherGroup | "all"; label: string; desc: string }>
  >(() => {
    const kejuruanCount = teachers.filter((t) => t.grp === "kejuruan").length;
    const agamaCount = teachers.filter((t) => t.grp === "agama").length;
    const akademikCount = teachers.filter((t) => t.grp === "akademik").length;
    return [
      {
        id: "kejuruan",
        label: `Kejuruan (${kejuruanCount})`,
        desc: "Pembimbing rekayasa perangkat lunak, gim, basis data, dan jaringan.",
      },
      {
        id: "agama",
        label: `Agama (${agamaCount})`,
        desc: "Pembimbing adab, Al-Qur'an, akidah akhlak, dan fikih madrasah.",
      },
      {
        id: "akademik",
        label: `Akademik (${akademikCount})`,
        desc: "Pengajar matematika, bahasa, sains, sejarah, dan wawasan kebangsaan.",
      },
      {
        id: "all",
        label: `Semua (${teachers.length})`,
        desc: "Seluruh pendidik & Wali Kelas XII PPLG 1 MAKN Ende.",
      },
    ];
  }, [teachers]);

  const singleRailTeachers = React.useMemo(() => {
    return teachers
      .filter((t) => (activeGroup === "all" ? true : t.grp === activeGroup))
      .map((t) => teacherToLanyardMember(t));
  }, [teachers, activeGroup]);

  const currentTabMeta =
    groupTabs.find((t) => t.id === activeGroup) ?? groupTabs[0]!;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        context={`Pendidik MAKN Ende — ${teachers.length} guru pembimbing`}
        title="Guru Pembimbing & Wali Kelas"
        description="Apresiasi tulus untuk Bapak dan Ibu Guru yang membimbing langkah keluarga XII PPLG 1 selama tiga tahun di madrasah."
      />

      {/* Homeroom Spotlight (30% Secondary Surface + 10% Accent Border Anchor) */}
      {homeroomTeacher && homeroomCard && (
        <section
          aria-labelledby="homeroom-heading"
          className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12"
        >
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-2xs lg:col-span-5">
            <div className="flex items-center justify-between text-xs font-medium text-primary">
              <span>Wali Kelas XII PPLG 1</span>
              <span className="font-mono text-[11px] text-muted-foreground">
                2024–2027
              </span>
            </div>

            <div className="mt-5 flex items-center gap-4">
              <div className="relative size-20 shrink-0 overflow-hidden rounded-xl border border-border bg-secondary">
                {homeroomCard.image ? (
                  <img
                    src={homeroomCard.image}
                    alt={homeroomTeacher.full_name}
                    referrerPolicy="no-referrer"
                    className="public-film-photo size-full object-cover"
                  />
                ) : null}
              </div>
              <div className="min-w-0">
                <h2
                  id="homeroom-heading"
                  className="font-serif text-xl font-bold text-foreground sm:text-2xl"
                >
                  {homeroomTeacher.full_name}
                </h2>
                <p className="mt-1 text-xs font-medium text-muted-foreground">
                  {homeroomTeacher.title}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-start gap-3 border-t border-border pt-4">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <HeartHandshake className="size-4" aria-hidden="true" />
              </span>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Terima kasih {homeroomTeacher.full_name} telah menjadi orang tua
                kedua kami di madrasah dan membimbing kami dengan tulus.
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-center rounded-2xl border border-border border-l-4 border-l-primary bg-secondary/45 p-6 sm:p-8 lg:col-span-7">
            <p className="font-mono text-xs font-medium text-primary">
              Pesan Wali Kelas untuk Angkatan &apos;27
            </p>
            <blockquote className="mt-3 font-serif text-xl font-semibold italic leading-relaxed text-foreground sm:text-2xl">
              &ldquo;{homeroomTeacher.message}&rdquo;
            </blockquote>
          </div>
        </section>
      )}

      {/* Teacher Group Filter & 3D Lanyard Rail */}
      <div className="mt-8">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div
            role="tablist"
            aria-label="Kelompok bidang guru"
            className="no-scrollbar inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-border bg-secondary/70 p-1 sm:flex-wrap"
          >
            {groupTabs.map((tab) => {
              const active = activeGroup === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setActiveGroup(tab.id)}
                  className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? "border-primary/40 bg-card text-primary shadow-2xs"
                      : "border-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground"
                  }`}
                >
                  <GraduationCap className="size-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <p className="text-xs text-muted-foreground">{currentTabMeta.desc}</p>
        </div>

        <div className="mt-5">
          <Adaptive
            simple={
              <FlatIdCardRail
                items={singleRailTeachers}
                eyebrow={`Rel Besi Tunggal — ${singleRailTeachers.length} Pendidik`}
                heading={currentTabMeta.label}
                caption="Klik kartu untuk balik profil, gunakan panah untuk geser."
                labels={SITE_CONTENT.lanyardLabels}
              />
            }
            hd={
              <SingleIronRailLanyard
                railKey={`single-teacher-rail-${activeGroup}`}
                items={singleRailTeachers}
                eyebrow={`Rel Besi 3D — ${singleRailTeachers.length} Pendidik`}
                heading={currentTabMeta.label}
                caption="Klik kartu untuk balik profil, tarik untuk efek pegas, geser untuk jelajah."
                labels={SITE_CONTENT.lanyardLabels}
              />
            }
          />
        </div>
      </div>
    </div>
  );
}
