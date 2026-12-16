"use client";

import * as React from "react";

interface PageHeaderProps {
  title: string;
  description?: string;
  context?: string;
  aside?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  headingId?: string;
}

/**
 * Header halaman terstruktur & hemat kode (DRY) untuk seluruh halaman arsip.
 * Menghindari label ALL-CAPS berlebihan dan kotak statistik duplikat.
 */
export function PageHeader({
  title,
  description,
  context,
  aside,
  children,
  className = "",
  headingId,
}: PageHeaderProps) {
  return (
    <header
      className={`border-b border-border pb-6 ${className}`}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 max-w-2xl">
          {context && (
            <p className="inline-flex items-center gap-2 font-mono text-xs font-medium text-primary">
              <span
                aria-hidden="true"
                className="inline-block h-1.5 w-1.5 rounded-full bg-primary"
              />
              <span>{context}</span>
            </p>
          )}
          <h1
            id={headingId}
            className="mt-1.5 font-serif text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-[2.65rem] lg:leading-[1.08]"
          >
            {title}
          </h1>
          {description && (
            <p className="mt-2 font-sans text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
              {description}
            </p>
          )}
        </div>

        {aside && (
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {aside}
          </div>
        )}
      </div>

      {children && <div className="mt-5">{children}</div>}
    </header>
  );
}
