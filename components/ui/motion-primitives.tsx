"use client";

import * as React from "react";
import { AnimatePresence, MotionConfig, motion, useInView } from "motion/react";
import { X } from "lucide-react";
import {
  MOTION_DISTANCE,
  MOTION_DURATION,
  MOTION_EASE,
  prefersReducedMotion,
} from "@/lib/motion-tokens";

/**
 * Global MotionConfig root so every Motion interaction honors OS reduced-motion settings.
 */
export function MotionRootProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

interface EditorialButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
  magnetic?: boolean;
}

export function EditorialButton({
  variant = "primary",
  className = "",
  children,
  disabled,
  ...rest
}: EditorialButtonProps) {
  const baseStyles =
    variant === "primary"
      ? "bg-primary text-primary-foreground border border-primary hover:opacity-92 shadow-2xs"
      : variant === "secondary"
        ? "bg-card text-foreground border border-border hover:border-primary/45 hover:bg-secondary"
        : "bg-transparent text-foreground border border-transparent hover:bg-secondary";

  return (
    <motion.button
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      transition={MOTION_EASE.springTactile}
      className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-4 py-2 font-sans text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 sm:text-sm ${baseStyles} ${className}`}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </motion.button>
  );
}

interface EditorialLinkButtonProps
  extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  variant?: "primary" | "secondary";
  magnetic?: boolean;
}

export function EditorialLinkButton({
  variant = "primary",
  className = "",
  children,
  ...rest
}: EditorialLinkButtonProps) {
  const baseStyles =
    variant === "primary"
      ? "bg-primary text-primary-foreground border border-primary hover:opacity-92 shadow-2xs"
      : "bg-card text-foreground border border-border hover:border-primary/45 hover:bg-secondary";

  return (
    <motion.a
      whileTap={{ scale: 0.98 }}
      transition={MOTION_EASE.springTactile}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2.5 font-sans text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-5 sm:text-sm ${baseStyles} ${className}`}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </motion.a>
  );
}

export function SplitLineHeading({
  as = "h1",
  children,
  className = "",
  id,
  delay = 0,
}: {
  as?: "h1" | "h2" | "h3";
  children: React.ReactNode;
  className?: string;
  id?: string;
  delay?: number;
}) {
  const Tag = as;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: MOTION_DURATION.fast,
        delay,
        ease: MOTION_EASE.editorial,
      }}
    >
      <Tag id={id} className={className}>
        {children}
      </Tag>
    </motion.div>
  );
}

export function EditorialDivider({
  label,
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  if (!label) {
    return (
      <div aria-hidden="true" className={`h-px w-full bg-border ${className}`} />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`flex items-center gap-3 ${className}`}
    >
      <div className="h-px flex-1 bg-border" />
      <span className="shrink-0 font-mono text-[11px] font-medium text-muted-foreground">
        {label}
      </span>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

export function EditorialReveal({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.12 });

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: MOTION_DISTANCE.sm }}
      animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: MOTION_DISTANCE.sm }}
      transition={{
        duration: MOTION_DURATION.fast,
        delay,
        ease: MOTION_EASE.editorial,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function DrawnHairlineRule({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`ikat-divider ${className}`} />;
}

/**
 * Clean container wrapper preserving backward-compatible API without decorative cursor-glow slop.
 */
export function TiltRevealCard({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  enableTilt?: boolean;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.1 });

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 10 }}
      animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
      transition={{
        duration: MOTION_DURATION.fast,
        delay,
        ease: MOTION_EASE.editorial,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ClipPathMedia({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.15 });

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 8 }}
      animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
      transition={{
        duration: MOTION_DURATION.medium,
        delay,
        ease: MOTION_EASE.editorial,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function CountUpNumber({
  value,
  className = "",
}: {
  value: number;
  className?: string;
}) {
  const ref = React.useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const [display, setDisplay] = React.useState(value);
  const prevRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (!inView) return;
    if (prefersReducedMotion()) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }

    const startVal = prevRef.current === null ? 0 : prevRef.current;
    const durationMs = 520;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(startVal + (value - startVal) * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        prevRef.current = value;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, inView]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {display}
    </span>
  );
}

export function MonochromeShimmer({
  className = "h-24 w-full rounded-xl",
}: {
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`luxury-shimmer rounded-xl bg-muted ${className}`}
    />
  );
}

interface FloatingInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  id: string;
}

export function FloatingInput({
  label,
  id,
  value,
  className = "",
  placeholder = " ",
  ...rest
}: FloatingInputProps) {
  return (
    <div className="relative">
      <input
        id={id}
        value={value}
        placeholder={placeholder}
        className={`peer w-full rounded-lg border border-border bg-background px-3 pt-5 pb-2 text-sm text-foreground transition-colors focus:border-primary focus:outline-none ${className}`}
        {...rest}
      />
      <label
        htmlFor={id}
        className="pointer-events-none absolute top-2 left-3 origin-left text-[11px] font-medium text-muted-foreground transition-[top,font-size,color] duration-150 peer-placeholder-shown:top-3.5 peer-placeholder-shown:text-xs peer-focus:top-2 peer-focus:text-[11px] peer-focus:text-primary"
      >
        {label}
      </label>
    </div>
  );
}

interface FloatingTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  id: string;
}

export function FloatingTextarea({
  label,
  id,
  value,
  className = "",
  placeholder = " ",
  ...rest
}: FloatingTextareaProps) {
  return (
    <div className="relative">
      <textarea
        id={id}
        value={value}
        placeholder={placeholder}
        className={`peer w-full rounded-lg border border-border bg-background px-3 pt-5 pb-2 text-sm leading-relaxed text-foreground transition-colors focus:border-primary focus:outline-none ${className}`}
        {...rest}
      />
      <label
        htmlFor={id}
        className="pointer-events-none absolute top-2 left-3 origin-left text-[11px] font-medium text-muted-foreground transition-[top,font-size,color] duration-150 peer-placeholder-shown:top-3.5 peer-placeholder-shown:text-xs peer-focus:top-2 peer-focus:text-[11px] peer-focus:text-primary"
      >
        {label}
      </label>
    </div>
  );
}

export function EditorialModal({
  open,
  onClose,
  title,
  ariaLabel,
  children,
  maxWidthClass = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  ariaLabel: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  const panelRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;

    const getFocusable = () => {
      if (!panel) return [] as HTMLElement[];
      return Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
        )
      );
    };

    getFocusable()[0]?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab") {
        const focusables = getFocusable();
        if (focusables.length === 0) return;
        const firstEl = focusables[0]!;
        const lastEl = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center p-0 sm:items-center sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 bg-foreground/45 backdrop-blur-[2px]"
          />

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={MOTION_EASE.springTactile}
            className={`relative z-10 max-h-[86dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl border border-border bg-card p-5 text-card-foreground shadow-xl sm:rounded-2xl ${maxWidthClass}`}
          >
            {title && (
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-border pb-3">
                <h2 className="font-serif text-lg font-bold text-foreground">
                  {title}
                </h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup dialog"
                  className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            )}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
