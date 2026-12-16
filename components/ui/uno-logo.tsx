"use client";

import * as React from "react";

interface UnoLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Emblem resmi "UNO" — Kelas XII PPLG 1 MAKN Ende.
 * Mengikuti sistem warna 60-30-10 (Slate Struktur + Aksen Kelimutu Teal).
 */
export function UnoLogo({ size = "md", className = "" }: UnoLogoProps) {
  const dimensions =
    size === "sm"
      ? "size-8"
      : size === "lg"
        ? "size-11"
        : "size-9 sm:size-10";

  return (
    <span
      aria-hidden="true"
      className={`inline-flex ${dimensions} shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary text-primary-foreground shadow-xs transition-transform duration-200 group-hover:scale-[1.03] select-none ${className}`}
    >
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="size-full p-1"
      >
        <rect
          x="3"
          y="3"
          width="42"
          height="42"
          rx="9"
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="1.5"
        />
        <text
          x="24"
          y="27"
          textAnchor="middle"
          fontFamily="var(--font-display-serif), Georgia, serif"
          fontSize="14.5"
          fontWeight="700"
          letterSpacing="0.8"
          fill="currentColor"
        >
          UNO
        </text>
        <path
          d="M16 34.5L13 36.8L16 39.1"
          stroke="currentColor"
          strokeOpacity="0.72"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="24" cy="36.8" r="1.6" fill="currentColor" fillOpacity="0.82" />
        <path
          d="M32 34.5L35 36.8L32 39.1"
          stroke="currentColor"
          strokeOpacity="0.72"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
