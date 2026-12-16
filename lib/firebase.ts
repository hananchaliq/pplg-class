import {
  deleteApp,
  getApps,
  initializeApp,
  type FirebaseApp,
  type FirebaseOptions,
} from "firebase/app";
import {
  getAuth,
  signInWithEmailAndPassword,
  type Auth,
  type User,
} from "firebase/auth";
import {
  doc,
  getDoc,
  getFirestore,
  initializeFirestore,
  terminate,
  type Firestore,
} from "firebase/firestore";

export const COLLECTIONS = {
  students: "students",
  teachers: "teachers",
  mediaItems: "media_items",
  mediaFiles: "media_files",
  dreams: "dreams",
  dreamCheers: "dream_cheers",
  memoryEntries: "memory_entries",
  timeCapsules: "time_capsules",
  thanks: "thanks",
  works: "works",
  polls: "polls",
  pollVotes: "poll_votes",
  siteSettings: "site_settings",
  system: "system",
} as const;

export const FIREBASE_SERVER_APP_NAME = "pplg-unox-server";

export interface FirebaseRuntimeConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  databaseId: string;
  serverEmail: string;
  serverPassword: string;
  serverUid: string;
  configured: boolean;
  missingKeys: string[];
}

interface FirebaseServerState {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  fingerprint: string;
  authPromise: Promise<User> | null;
}

declare global {
  var __pplgFirebaseServerState: FirebaseServerState | undefined;
}

function readEnv(primary: string, fallback?: string): string {
  const val = (process.env[primary] || (fallback ? process.env[fallback] : "") || "").trim();
  if (
    !val ||
    val.includes("ISI_") ||
    val.includes("project-id-firebase-anda") ||
    val.includes("GANTI_DENGAN_")
  ) {
    return "";
  }
  return val;
}

export function getFirebaseConfig(): FirebaseRuntimeConfig {
  const apiKey = readEnv("FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_API_KEY");
  const authDomain = readEnv("FIREBASE_AUTH_DOMAIN", "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN");
  const projectId = readEnv("FIREBASE_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_PROJECT_ID");
  const storageBucket = readEnv(
    "FIREBASE_STORAGE_BUCKET",
    "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET"
  );
  const messagingSenderId = readEnv(
    "FIREBASE_MESSAGING_SENDER_ID",
    "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"
  );
  const appId = readEnv("FIREBASE_APP_ID", "NEXT_PUBLIC_FIREBASE_APP_ID");
  const databaseId = readEnv("FIREBASE_DATABASE_ID") || "(default)";
  const serverEmail = readEnv("FIREBASE_SERVER_EMAIL");
  const serverPassword = readEnv("FIREBASE_SERVER_PASSWORD");
  const serverUid = readEnv("FIREBASE_SERVER_UID");

  const missingKeys: string[] = [];
  if (!apiKey) missingKeys.push("FIREBASE_API_KEY");
  if (!projectId) missingKeys.push("FIREBASE_PROJECT_ID");
  if (!appId) missingKeys.push("FIREBASE_APP_ID");
  if (!serverEmail) missingKeys.push("FIREBASE_SERVER_EMAIL");
  if (!serverPassword) missingKeys.push("FIREBASE_SERVER_PASSWORD");

  return {
    apiKey,
    authDomain: authDomain || (projectId ? `${projectId}.firebaseapp.com` : ""),
    projectId,
    storageBucket:
      storageBucket || (projectId ? `${projectId}.firebasestorage.app` : ""),
    messagingSenderId,
    appId,
    databaseId,
    serverEmail,
    serverPassword,
    serverUid,
    configured: missingKeys.length === 0,
    missingKeys,
  };
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseConfig().configured;
}

/**
 * Strip keys whose value is `undefined` recursively so Firestore setDoc/updateDoc never rejects them.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function getOrCreateFirebaseState(config: FirebaseRuntimeConfig): FirebaseServerState {
  const fingerprint = `${config.projectId}::${config.databaseId}::${config.serverEmail}`;
  const existing = globalThis.__pplgFirebaseServerState;
  if (existing && existing.fingerprint === fingerprint) {
    return existing;
  }

  const existingApp = getApps().find((a) => a.name === FIREBASE_SERVER_APP_NAME);
  const options: FirebaseOptions = {
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    storageBucket: config.storageBucket,
    messagingSenderId: config.messagingSenderId,
    appId: config.appId,
  };

  const app = existingApp ?? initializeApp(options, FIREBASE_SERVER_APP_NAME);
  const auth = getAuth(app);

  let db: Firestore;
  try {
    db = initializeFirestore(
      app,
      { ignoreUndefinedProperties: true },
      config.databaseId === "(default)" ? undefined : config.databaseId
    );
  } catch {
    db =
      config.databaseId === "(default)"
        ? getFirestore(app)
        : getFirestore(app, config.databaseId);
  }

  const state: FirebaseServerState = {
    app,
    auth,
    db,
    fingerprint,
    authPromise: null,
  };
  globalThis.__pplgFirebaseServerState = state;
  return state;
}

async function ensureServerAuthenticated(
  state: FirebaseServerState,
  config: FirebaseRuntimeConfig
): Promise<User> {
  const current = state.auth.currentUser;
  if (current && current.email?.toLowerCase() === config.serverEmail.toLowerCase()) {
    return current;
  }

  if (state.authPromise) {
    return state.authPromise;
  }

  state.authPromise = signInWithEmailAndPassword(
    state.auth,
    config.serverEmail,
    config.serverPassword
  )
    .then((cred) => {
      if (config.serverUid && cred.user.uid !== config.serverUid) {
        throw new Error(
          "UID akun server Firebase tidak sesuai dengan FIREBASE_SERVER_UID yang dikonfigurasi."
        );
      }
      return cred.user;
    })
    .finally(() => {
      state.authPromise = null;
    });

  return state.authPromise;
}

/**
 * Return an authenticated Firestore instance for Next.js Server Components and API Route Handlers.
 * Uses the dedicated Firebase Auth server user locked in firestore.rules.
 */
export async function getServerFirestore(): Promise<Firestore> {
  const config = getFirebaseConfig();
  if (!config.configured) {
    throw new Error(
      `Konfigurasi Firebase belum lengkap. Variabel yang belum diisi: ${config.missingKeys.join(", ")}.`
    );
  }

  const state = getOrCreateFirebaseState(config);
  await ensureServerAuthenticated(state, config);
  return state.db;
}

/**
 * Verify live Firestore connectivity and authentication permissions.
 */
export async function testFirebaseConnection(): Promise<{
  ok: boolean;
  configured: boolean;
  projectId: string;
  databaseId: string;
  missingKeys: string[];
  error?: string;
}> {
  const config = getFirebaseConfig();
  if (!config.configured) {
    return {
      ok: false,
      configured: false,
      projectId: config.projectId,
      databaseId: config.databaseId,
      missingKeys: config.missingKeys,
      error: `Variabel Firebase belum lengkap: ${config.missingKeys.join(", ")}.`,
    };
  }

  try {
    const db = await getServerFirestore();
    await getDoc(doc(db, COLLECTIONS.siteSettings, "main"));
    return {
      ok: true,
      configured: true,
      projectId: config.projectId,
      databaseId: config.databaseId,
      missingKeys: [],
    };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Gagal terhubung ke Cloud Firestore Firebase.";
    return {
      ok: false,
      configured: true,
      projectId: config.projectId,
      databaseId: config.databaseId,
      missingKeys: [],
      error: msg,
    };
  }
}

/**
 * Gracefully close Firestore & Firebase App connections for standalone CLI scripts and tests.
 */
export async function closeServerFirebase(): Promise<void> {
  const state = globalThis.__pplgFirebaseServerState;
  globalThis.__pplgFirebaseServerState = undefined;
  if (!state) return;
  await terminate(state.db).catch(() => {});
  await deleteApp(state.app).catch(() => {});
}
