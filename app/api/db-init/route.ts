import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isAuthorizedAdmin } from "@/lib/admin-auth";
import {
  getFirebaseConfig,
  testFirebaseConnection,
} from "@/lib/firebase";
import { rebuildPublicSnapshot } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const isAdmin = isAuthorizedAdmin(req);
  const status = await testFirebaseConnection();

  if (!isAdmin) {
    return NextResponse.json(
      {
        ok: true,
        firebaseConfigured: status.configured,
        dbConnected: status.ok,
        missingTables: false,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const cfg = getFirebaseConfig();
  return NextResponse.json(
    {
      ok: true,
      firebaseConfigured: status.configured,
      firebaseProjectId: cfg.projectId,
      firebaseDatabaseId: cfg.databaseId,
      missingKeys: status.missingKeys,
      dbConnected: status.ok,
      missingTables: false,
      dbError: status.error ?? null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const bodyToken =
      typeof body?.sessionToken === "string" ? body.sessionToken : undefined;
    const isAdmin = isAuthorizedAdmin(req, bodyToken);

    if (!isAdmin) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Akses ditolak. Hanya admin terautentikasi yang dapat memverifikasi ulang & menyinkronkan database.",
        },
        { status: 401 }
      );
    }

    const status = await testFirebaseConnection();
    if (!status.ok) {
      return NextResponse.json(
        {
          ok: false,
          dbConnected: false,
          missingTables: false,
          missingKeys: status.missingKeys,
          error:
            status.error ||
            "Firebase Cloud Firestore belum terhubung. Periksa variabel lingkungan Firebase.",
        },
        { status: 400 }
      );
    }

    await rebuildPublicSnapshot();
    revalidatePath("/", "layout");

    return NextResponse.json({
      ok: true,
      dbConnected: true,
      firebaseConnected: true,
      missingTables: false,
      projectId: status.projectId,
      databaseId: status.databaseId,
      message:
        "Berhasil terkoneksi ke Firebase Cloud Firestore (Spark Standard Edition)!",
    });
  } catch (err) {
    console.error("[api/db-init] error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal memverifikasi koneksi Firebase Firestore." },
      { status: 500 }
    );
  }
}
