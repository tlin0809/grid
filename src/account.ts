import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { decideSync, normalizeAccountEmail, type SyncAction } from "./syncDecision";
import {
  adoptSchedule,
  lessonCount,
  loadStore,
  normalizeStore,
  parseRevision,
  readStoredSchedule,
  scheduleRevision,
  stampSchedule,
} from "./storage";
import type { Store } from "./types";

const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? "";
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? "";

export const accountConfigured = url.startsWith("https://") && anonKey.length > 20;

const client: SupabaseClient | null = accountConfigured
  ? createClient(url, anonKey, {
      auth: {
        flowType: "pkce",
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export function accountRedirect(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).href;
}

export function authRedirectFailed(): boolean {
  const current = new URL(window.location.href);
  const hash = new URLSearchParams(current.hash.replace(/^#/, ""));
  return current.searchParams.has("error") || hash.has("error");
}

export async function sendSignInLink(value: string): Promise<void> {
  const email = normalizeAccountEmail(value);
  if (!email) throw new Error("Enter the email address you want to use.");
  if (!client) throw new Error("Sign-in is not set up on this copy of Grid yet.");
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: accountRedirect(), shouldCreateUser: true },
  });
  if (!error) return;
  if (error.status === 429) throw new Error("Wait a minute, then request another link.");
  throw new Error("The sign-in link could not be sent. Try again.");
}

export async function signOutAccount(): Promise<void> {
  if (!client) return;
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw new Error("Could not sign out on this device.");
}

export function watchAccount(onChange: (email: string | null, sync: boolean) => void): () => void {
  if (!client) {
    onChange(null, false);
    return () => {};
  }
  const { data } = client.auth.onAuthStateChange((event, session) => {
    const email = session?.user.email ?? null;
    const sync = Boolean(email) && (event === "INITIAL_SESSION" || event === "SIGNED_IN");
    onChange(email, sync);
  });
  return () => data.subscription.unsubscribe();
}

export function clearAuthRedirect(): void {
  const current = new URL(window.location.href);
  let changed = false;
  for (const key of ["code", "error", "error_code", "error_description", "state"]) {
    if (!current.searchParams.has(key)) continue;
    current.searchParams.delete(key);
    changed = true;
  }
  if (current.hash.includes("access_token") || current.hash.includes("error")) {
    current.hash = "";
    changed = true;
  }
  if (!changed) return;
  window.history.replaceState(null, "", `${current.pathname}${current.search}${current.hash}`);
}

type RemoteSchedule = { store: Store; updatedAt: string };

async function fetchRemote(): Promise<RemoteSchedule | null> {
  if (!client) return null;
  const { data, error } = await client.from("schedules").select("document, updated_at").maybeSingle();
  if (error) throw error;
  if (!data?.document || typeof data.document !== "object" || Array.isArray(data.document)) return null;
  const record = data.document as Record<string, unknown>;
  const store = normalizeStore(record);
  if (!store?.active) return null;
  const updatedAt = parseRevision(record.updatedAt) ?? parseRevision(data.updated_at) ?? "";
  return { store, updatedAt };
}

async function uploadStored(): Promise<void> {
  if (!client) return;
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw userError ?? new Error("signed out");
  const document = readStoredSchedule();
  if (!document) throw new Error("This schedule is too large to sync.");
  const { error } = await client.from("schedules").upsert(
    { user_id: userData.user.id, document },
    { onConflict: "user_id" },
  );
  if (error) throw error;
}

let chain: Promise<{ action: SyncAction; store?: Store }> = Promise.resolve({ action: "same" });

export function reconcile(): Promise<{ action: SyncAction; store?: Store }> {
  const run = chain.then(
    () => reconcileOnce(),
    () => reconcileOnce(),
  );
  chain = run.then(
    (result) => result,
    () => ({ action: "same" }),
  );
  return run;
}

async function reconcileOnce(): Promise<{ action: SyncAction; store?: Store }> {
  if (!client) return { action: "same" };
  const { data } = await client.auth.getSession();
  if (!data.session) return { action: "same" };
  const local = loadStore();
  const remote = await fetchRemote();
  const action = decideSync({
    localActive: local.active !== null,
    localLessons: lessonCount(local),
    localUpdatedAt: scheduleRevision(),
    remote: remote ? { lessons: lessonCount(remote.store), updatedAt: remote.updatedAt } : null,
  });
  if (action === "push") {
    if (local.active) {
      if (!scheduleRevision()) stampSchedule(local);
      await uploadStored();
    }
    return { action: "push" };
  }
  if (action === "pull" && remote) {
    adoptSchedule(remote.store, remote.updatedAt);
    return { action: "pull", store: remote.store };
  }
  return { action: "same" };
}

let pushTimer: number | null = null;
let pushFailed = false;

export function schedulePush(): void {
  if (!client) return;
  if (pushTimer !== null) window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => {
    pushTimer = null;
    void pushCurrent();
  }, 700);
}

export async function pushCurrent(): Promise<void> {
  if (pushTimer !== null) {
    window.clearTimeout(pushTimer);
    pushTimer = null;
  }
  if (!client) return;
  const { data } = await client.auth.getSession();
  if (!data.session) return;
  try {
    await uploadStored();
    pushFailed = false;
  } catch {
    if (pushFailed) return;
    pushFailed = true;
    throw new Error("Saved on this device. Sync did not reach your account.");
  }
}
