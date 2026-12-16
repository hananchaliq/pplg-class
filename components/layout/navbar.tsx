"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  Box,
  Layers,
  Menu,
  Moon,
  Music2,
  Pause,
  Sun,
  X,
} from "lucide-react";
import { UnoLogo } from "@/components/ui/uno-logo";
import { useTheme } from "@/lib/theme";
import { useVisualTier } from "@/lib/visual-tier";
import { useSadAudio } from "@/lib/sad-audio";
import { usePageFlipSound } from "@/lib/page-flip-audio";
import { SITE_CONTENT } from "@/lib/content";
import { MOTION_EASE } from "@/lib/motion-tokens";
import { navigateWithVanishingPoint } from "@/components/layout/vanishing-page-transition";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { tier, setManualTier } = useVisualTier();
  const { playing: isPlaying, toggleAudio } = useSadAudio();
  const { playPageFlip } = usePageFlipSound();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const handleNavClick = (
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
    setMobileOpen(false);
    playPageFlip();
    navigateWithVanishingPoint(href, router);
  };

  const handleToggle3D = () => {
    setManualTier(tier === "hd" ? "simple" : "hd");
  };

  const is3D = tier === "hd";

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Brand Lockup */}
        <Link
          href="/"
          onClick={(e) => handleNavClick(e, "/")}
          className="group flex min-w-0 items-center gap-2.5 rounded-lg py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
        >
          <UnoLogo size="md" />
          <div className="min-w-0 leading-tight">
            <span className="block truncate font-serif text-base font-bold tracking-tight text-foreground sm:text-lg">
              {SITE_CONTENT.school.className}
            </span>
            <span className="block truncate font-sans text-[11px] font-medium text-muted-foreground">
              {SITE_CONTENT.school.shortSchool}
            </span>
          </div>
        </Link>

        {/* Primary Navigation (Desktop) */}
        <nav
          aria-label="Navigasi utama"
          className="hidden items-center gap-1 lg:flex"
        >
          {SITE_CONTENT.nav.links.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={(e) => handleNavClick(e, item.href)}
                aria-current={active ? "page" : undefined}
                className={`relative inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "bg-primary/10 font-semibold text-primary"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
              >
                <span>{item.label}</span>
                {active && (
                  <motion.span
                    layoutId="nav-active-underline"
                    transition={MOTION_EASE.springNav}
                    aria-hidden="true"
                    className="absolute inset-x-2.5 -bottom-[15px] h-[2px] rounded-full bg-primary"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Utility Controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Audio Control */}
          <button
            type="button"
            onClick={() => toggleAudio()}
            aria-label={isPlaying ? "Jeda musik latar" : "Putar musik latar"}
            aria-pressed={isPlaying}
            title={isPlaying ? "Jeda musik latar" : "Putar musik latar"}
            className={`inline-flex h-9 min-w-[36px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
              isPlaying
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground"
            }`}
          >
            {isPlaying ? (
              <Pause className="size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Music2 className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden xl:inline">
              {isPlaying ? "Musik Aktif" : "Musik"}
            </span>
          </button>

          {/* 3D / 2D Mode Toggle */}
          <button
            type="button"
            onClick={handleToggle3D}
            aria-label={
              is3D
                ? "Mode 3D aktif, klik untuk beralih ke mode ringan 2D"
                : "Mode ringan 2D aktif, klik untuk mengaktifkan mode 3D"
            }
            aria-pressed={is3D}
            title={is3D ? "Visual 3D Interaktif Aktif" : "Aktifkan Visual 3D"}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
              is3D
                ? "border-primary/45 bg-primary/12 text-primary"
                : "border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground"
            }`}
          >
            {is3D ? (
              <Box className="size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Layers className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="font-mono text-[11px]">{is3D ? "3D" : "2D"}</span>
          </button>

          {/* Light / Dark Mode Toggle */}
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            aria-label={
              theme === "dark" ? "Beralih ke mode terang" : "Beralih ke mode gelap"
            }
            title={theme === "dark" ? "Mode Terang" : "Mode Gelap"}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
          >
            {theme === "dark" ? (
              <Sun className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <Moon className="size-3.5 shrink-0 text-foreground" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {theme === "dark" ? "Terang" : "Gelap"}
            </span>
          </button>

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-secondary lg:hidden"
          >
            {mobileOpen ? (
              <X className="size-4" aria-hidden="true" />
            ) : (
              <Menu className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.nav
            id="mobile-nav-drawer"
            aria-label="Navigasi seluler"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: MOTION_EASE.editorial }}
            className="overscroll-contain border-t border-border bg-card px-4 py-3 shadow-lg lg:hidden"
          >
            <div className="grid grid-cols-2 gap-1.5">
              {SITE_CONTENT.nav.links.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={(e) => handleNavClick(e, item.href)}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[44px] items-center justify-between rounded-lg border px-3 text-sm font-medium transition-colors ${
                      active
                        ? "border-primary/40 bg-primary/10 font-semibold text-primary"
                        : "border-transparent bg-secondary/60 text-foreground hover:bg-secondary"
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="size-1.5 shrink-0 rounded-full bg-primary"
                      />
                    )}
                  </Link>
                );
              })}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
