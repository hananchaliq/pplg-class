"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Flame,
  RefreshCw,
  ServerCrash,
} from "lucide-react";
import { notifyPublicDataUpdated } from "@/lib/use-public-data";

export function DbConnectionGuard({
  dbConnected,
  dbError,
  children,
}: {
  dbConnected: boolean;
  missingTables?: boolean;
  dbError?: string | null;
  children: React.ReactNode;
}) {
  const [checking, setChecking] = React.useState(false);
  const [statusMsg, setStatusMsg] = React.useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  if (dbConnected) {
    return <>{children}</>;
  }

  const handleRecheckConnection = async () => {
    setChecking(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/db-init", {
        method: "GET",
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok && json.ok && json.dbConnected) {
        setStatusMsg({
          ok: true,
          text: "Koneksi Firebase Cloud Firestore aktif! Memuat halaman...",
        });
        notifyPublicDataUpdated();
        window.location.reload();
      } else {
        setStatusMsg({
          ok: false,
          text:
            json.error ||
            "Firebase Cloud Firestore belum dapat diakses. Periksa konfigurasi variabel lingkungan Firebase.",
        });
      }
    } catch {
      setStatusMsg({
        ok: false,
        text: "Gagal memeriksa ulang status koneksi Firebase.",
      });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <div className="overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm">
        <div className="h-1 w-full bg-primary" aria-hidden="true" />

        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ServerCrash className="size-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-mono text-xs font-medium text-primary">
                  Koneksi Firebase Cloud Firestore
                </p>
                <h1 className="mt-0.5 font-serif text-2xl font-bold text-foreground sm:text-3xl">
                  Database Firebase Belum Terhubung
                </h1>
              </div>
            </div>

            <button
              type="button"
              disabled={checking}
              onClick={handleRecheckConnection}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <RefreshCw
                aria-hidden="true"
                className={`size-4 ${checking ? "animate-spin" : ""}`}
              />
              <span>
                {checking ? "Memeriksa…" : "Cek Ulang Koneksi Firestore"}
              </span>
            </button>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Website album kenangan ini menggunakan{" "}
            <strong className="text-foreground">
              Firebase Cloud Firestore (Spark Standard Edition — 100% Gratis)
            </strong>{" "}
            untuk menyimpan seluruh data kelas dan foto WebP terkompresi tanpa
            membutuhkan kartu kredit atau penyimpanan eksternal tambahan.
          </p>

          {dbError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-3 rounded-2xl border border-border bg-muted/60 p-4 text-xs leading-relaxed text-foreground"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-primary" />
              <div>
                <p className="font-bold">Detail Status dari Firebase:</p>
                <p className="mt-0.5 font-mono text-[11px] opacity-90">
                  {dbError}
                </p>
              </div>
            </div>
          )}

          <div className="mt-6 rounded-xl border border-border bg-secondary/40 p-5 sm:p-6">
            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
              <Flame className="size-4" aria-hidden="true" />
              <span>Checklist konfigurasi environment (.env.local / Vercel)</span>
            </div>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
              <li className="flex items-start gap-2">
                <Database className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <span>
                  Pastikan variabel{" "}
                  <code className="font-mono text-foreground">
                    FIREBASE_API_KEY
                  </code>
                  ,{" "}
                  <code className="font-mono text-foreground">
                    FIREBASE_PROJECT_ID
                  </code>
                  ,{" "}
                  <code className="font-mono text-foreground">
                    FIREBASE_APP_ID
                  </code>
                  ,{" "}
                  <code className="font-mono text-foreground">
                    FIREBASE_SERVER_EMAIL
                  </code>
                  , dan{" "}
                  <code className="font-mono text-foreground">
                    FIREBASE_SERVER_PASSWORD
                  </code>{" "}
                  sudah terisi di <code className="font-mono">.env.local</code>{" "}
                  (atau Environment Variables di dashboard hosting).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Database className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <span>
                  Pastikan aturan keamanan{" "}
                  <code className="font-mono text-foreground">
                    firestore.rules
                  </code>{" "}
                  telah di-deploy dan mengizinkan UID akun server Anda.
                </span>
              </li>
            </ul>
          </div>

          {statusMsg && (
            <div
              role="status"
              className={`mt-5 flex items-start gap-2.5 rounded-2xl border p-4 text-xs font-medium ${
                statusMsg.ok
                  ? "border-primary/40 bg-primary/10 text-foreground"
                  : "border-destructive/50 bg-destructive/10 text-foreground"
              }`}
            >
              {statusMsg.ok ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
              ) : (
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
