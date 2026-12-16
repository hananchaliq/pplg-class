"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { SITE_CONTENT } from "@/lib/content";
import { UnoLogo } from "@/components/ui/uno-logo";
import { usePageFlipSound } from "@/lib/page-flip-audio";
import { navigateWithVanishingPoint } from "@/components/layout/vanishing-page-transition";

export function Footer() {
  const router = useRouter();
  const { playPageFlip } = usePageFlipSound();

  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string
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
    navigateWithVanishingPoint(href, router);
  };

  return (
    <footer className="mt-16 border-t border-border bg-secondary/50 text-foreground">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12 md:items-start">
          {/* Identity */}
          <div className="md:col-span-5">
            <div className="flex items-center gap-3">
              <UnoLogo size="sm" />
              <div>
                <p className="font-serif text-base font-bold text-foreground">
                  {SITE_CONTENT.school.className} — {SITE_CONTENT.school.shortSchool}
                </p>
                <p className="font-sans text-xs text-muted-foreground">
                  {SITE_CONTENT.school.majorFull}
                </p>
              </div>
            </div>
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-muted-foreground">
              {SITE_CONTENT.school.tagline}
            </p>
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">
              {SITE_CONTENT.school.city} — {SITE_CONTENT.school.cohortYears}
            </p>
          </div>

          {/* Direct Navigation */}
          <div className="md:col-span-5">
            <p className="text-xs font-semibold text-foreground">
              Ruang Arsip Kelas
            </p>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-muted-foreground sm:grid-cols-3">
              {SITE_CONTENT.nav.links.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={(e) => handleLinkClick(e, item.href)}
                    className="inline-flex py-1 transition-colors hover:text-primary"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Admin & Governance */}
          <div className="flex flex-col items-start md:col-span-2 md:items-end">
            <p className="text-xs font-semibold text-foreground">Pengelola</p>
            <Link
              href="/admin"
              onClick={(e) => handleLinkClick(e, "/admin")}
              className="mt-3 inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
              <span>Panel Admin</span>
            </Link>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-border pt-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            {SITE_CONTENT.school.schoolName} — Angkatan{" "}
            {SITE_CONTENT.school.cohortYears}
          </p>
          <p>Disusun bersama keluarga besar UNO {SITE_CONTENT.school.className}.</p>
        </div>
      </div>
    </footer>
  );
}
