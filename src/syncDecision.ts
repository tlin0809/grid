export type SyncAction = "push" | "pull" | "same";

export function decideSync(input: {
  localActive: boolean;
  localLessons: number;
  localUpdatedAt: string | null;
  remote: { lessons: number; updatedAt: string } | null;
}): SyncAction {
  if (!input.remote) return input.localActive ? "push" : "same";
  if (!input.localActive) return "pull";
  if (input.localLessons > 0 && input.remote.lessons === 0) return "push";
  if (input.localLessons === 0 && input.remote.lessons > 0) return "pull";
  if (!input.localUpdatedAt && input.localLessons > 0) return "push";
  const localAt = input.localUpdatedAt ?? "";
  if (localAt > input.remote.updatedAt) return "push";
  if (input.remote.updatedAt > localAt) return "pull";
  return "same";
}

export function normalizeAccountEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (email.length < 6 || email.length > 254) return null;
  if (/[\s<>]/.test(email)) return null;
  if (!/^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,24}$/.test(email)) return null;
  return email;
}
