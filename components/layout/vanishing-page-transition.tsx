"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { useLoading } from "@/lib/loading-context";
import { useVisualTier } from "@/lib/visual-tier";
import { notifyRouteTransitionStart } from "@/lib/use-public-data";
import { MOTION_EASE } from "@/lib/motion-tokens";

export interface VanishingRouterLike {
  push: (href: string) => void;
}

/**
 * Navigasi SPA langsung tanpa tirai pemblokir layar atau jeda artifisial.
 * Tetap memicu event cleanup scene 3D sebelum perpindahan rute.
 */
export function navigateWithVanishingPoint(
  targetHref: string,
  router?: VanishingRouterLike | null
) {
  if (typeof window === "undefined") return;

  if (window.location.pathname === targetHref) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  notifyRouteTransitionStart();

  if (router) {
    router.push(targetHref);
  } else {
    window.location.assign(targetHref);
  }
}

export function triggerVanishingExit(
  _targetHref: string,
  onReady: () => void
) {
  onReady();
}

export function VanishingPageTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { tier } = useVisualTier();
  const { isLoaderUnmounted, markUnmounted } = useLoading();

  React.useEffect(() => {
    document.documentElement.dataset.visualTier = tier;
  }, [tier]);

  React.useEffect(() => {
    if (!isLoaderUnmounted) {
      markUnmounted();
    }
  }, [isLoaderUnmounted, markUnmounted]);

  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0.96, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: MOTION_EASE.editorial }}
      data-vanishing-stage
      className="w-full"
    >
      {children}
    </motion.div>
  );
}
