import { canonicalNames, parseStudentNames } from "./schedule";
import { isValidDate } from "./dates";
import { isValidTime, toMinutes } from "./time";
import {
  TEACHING_LOCATIONS,
  TEACHING_SUBJECTS,
  type CalendarBook,
  type Lesson,
  type RepeatMode,
  type ScheduleMode,
  type Store,
} from "./types";

const KEY = "grids-v1";
const MODES: ScheduleMode[] = ["school", "teaching", "life"];
let revision: string | null = null;

export function parseRevision(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  const max = Date.now() + 24 * 60 * 60 * 1000;
  return new Date(Math.min(time, max)).toISOString();
}

export function scheduleRevision(): string | null {
  return revision;
}

export function emptyBook(mode: ScheduleMode): CalendarBook {
  return {
    lessons: [],
    students: [],
    subjects: mode === "teaching" ? [...TEACHING_SUBJECTS] : [],
    locations: [],
    lastSubject: null,
  };
}

function emptyParked(): Record<ScheduleMode, CalendarBook> {
  return {
    school: emptyBook("school"),
    teaching: emptyBook("teaching"),
    life: emptyBook("life"),
  };
}

export function bookOf(store: Store): CalendarBook {
  return {
    lessons: store.lessons,
    students: store.students,
    subjects: store.subjects,
    locations: store.locations,
    lastSubject: store.lastSubject,
  };
}

function withBook(store: Store, book: CalendarBook): Store {
  return {
    ...store,
    lessons: book.lessons,
    students: book.students,
    subjects: book.subjects,
    locations: book.locations,
    lastSubject: book.lastSubject,
  };
}

function emptyStore(): Store {
  return {
    version: 2,
    name: "",
    active: null,
    ...emptyBook("teaching"),
    parked: emptyParked(),
  };
}

export function switchCalendar(current: Store, name: string, mode: ScheduleMode): Store {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!current.active) {
    return {
      ...emptyStore(),
      name: trimmed,
      active: mode,
      ...emptyBook(mode),
    };
  }
  if (current.active === mode) return { ...current, name: trimmed };
  const parked = { ...current.parked, [current.active]: bookOf(current) };
  const next = parked[mode] ?? emptyBook(mode);
  return withBook({ ...current, name: trimmed, active: mode, parked }, next);
}

function isMode(value: unknown): value is ScheduleMode {
  return value === "school" || value === "teaching" || value === "life";
}

function readName(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function repeatMode(value: unknown): RepeatMode {
  return value === "1" || value === "2" ? value : "never";
}

function seriesId(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function lessonStudents(raw: Record<string, unknown>): string[] {
  if (Array.isArray(raw.students)) {
    const listed = canonicalNames(
      [],
      raw.students
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim().replace(/\s+/g, " "))
        .filter(Boolean),
    );
    if (listed.length > 0) return listed;
  }
  if (typeof raw.student === "string") return canonicalNames([], parseStudentNames(raw.student));
  return [];
}

function cleanLabel(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function isPresetSubject(name: string): boolean {
  return TEACHING_SUBJECTS.some((item) => item.toLowerCase() === name.trim().toLowerCase());
}

export function isPresetLocation(name: string): boolean {
  return TEACHING_LOCATIONS.some((item) => item.toLowerCase() === name.trim().toLowerCase());
}

export function canonicalSubject(name: string, known: readonly string[]): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  const preset = TEACHING_SUBJECTS.find((item) => item.toLowerCase() === trimmed.toLowerCase());
  if (preset) return preset;
  return known.find((item) => item.toLowerCase() === trimmed.toLowerCase()) ?? trimmed;
}

export function canonicalLocation(name: string, known: readonly string[]): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  const preset = TEACHING_LOCATIONS.find((item) => item.toLowerCase() === trimmed.toLowerCase());
  if (preset) return preset;
  return known.find((item) => item.toLowerCase() === trimmed.toLowerCase()) ?? trimmed;
}

function sortNames(list: readonly string[]): string[] {
  const unique: string[] = [];
  for (const name of list) {
    const trimmed = name.trim().replace(/\s+/g, " ");
    if (!trimmed) continue;
    if (unique.some((item) => item.toLowerCase() === trimmed.toLowerCase())) continue;
    unique.push(trimmed);
  }
  return unique.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export function rememberIncoming(list: readonly string[], incoming: readonly string[], alreadyOnEntry: ReadonlySet<string>): string[] {
  const next = [...list];
  for (const name of incoming) {
    const trimmed = name.trim().replace(/\s+/g, " ");
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (next.some((item) => item.toLowerCase() === key)) continue;
    if (alreadyOnEntry.has(key)) continue;
    next.push(trimmed);
  }
  return sortNames(next);
}

export function normalizeSubjects(list: readonly string[]): string[] {
  return [...TEACHING_SUBJECTS, ...sortNames(list.filter((name) => !isPresetSubject(name)))];
}

export function rememberSubject(list: readonly string[], subject: string, alreadyOnEntry: ReadonlySet<string>): string[] {
  const canon = canonicalSubject(subject, list);
  if (!canon || isPresetSubject(canon)) return normalizeSubjects(list);
  return normalizeSubjects(rememberIncoming(list, [canon], alreadyOnEntry));
}

export function normalizeLocations(list: readonly string[]): string[] {
  return sortNames(list.filter((name) => !isPresetLocation(name)));
}

export function rememberLocation(list: readonly string[], location: string, alreadyOnEntry: ReadonlySet<string>): string[] {
  const canon = canonicalLocation(location, list);
  if (!canon || isPresetLocation(canon)) return normalizeLocations(list);
  return normalizeLocations(rememberIncoming(list, [canon], alreadyOnEntry));
}

export function locationOptions(mode: ScheduleMode, stored: readonly string[]): string[] {
  const custom = normalizeLocations(stored);
  if (mode !== "teaching") return custom;
  return [...TEACHING_LOCATIONS, ...custom];
}

function readLesson(value: unknown, mode: ScheduleMode): Lesson | null {
  if (!value || typeof value !== "object") return null;
  const lesson = value as Record<string, unknown>;
  const students = lessonStudents(lesson);
  const subject = mode === "teaching" ? canonicalSubject(cleanLabel(lesson.subject), []) : "";
  const location = canonicalLocation(cleanLabel(lesson.location), []);
  if (
    typeof lesson.id !== "string" ||
    lesson.id.length === 0 ||
    students.length === 0 ||
    (mode === "teaching" && subject.length === 0) ||
    typeof lesson.date !== "string" ||
    !isValidDate(lesson.date) ||
    typeof lesson.start !== "string" ||
    !isValidTime(lesson.start) ||
    typeof lesson.end !== "string" ||
    !isValidTime(lesson.end) ||
    toMinutes(lesson.start) >= toMinutes(lesson.end)
  ) {
    return null;
  }
  return {
    id: lesson.id,
    students,
    subject,
    date: lesson.date,
    start: lesson.start,
    end: lesson.end,
    location,
    repeat: repeatMode(lesson.repeat),
    seriesId: seriesId(lesson.seriesId),
  };
}

function readBook(value: unknown, mode: ScheduleMode): CalendarBook {
  const raw = value && typeof value === "object" ? (value as Partial<CalendarBook>) : {};
  const lessons = Array.isArray(raw.lessons)
    ? raw.lessons.map((lesson) => readLesson(lesson, mode)).filter((lesson): lesson is Lesson => lesson !== null)
    : [];
  const roster = Array.isArray(raw.students)
    ? raw.students.filter((name): name is string => typeof name === "string").flatMap((name) => parseStudentNames(name))
    : lessons.flatMap((lesson) => lesson.students);
  const subjects =
    mode === "teaching"
      ? normalizeSubjects(
          Array.isArray(raw.subjects)
            ? raw.subjects.filter((name): name is string => typeof name === "string")
            : lessons.map((lesson) => lesson.subject),
        )
      : [];
  const locations = normalizeLocations(
    Array.isArray(raw.locations)
      ? raw.locations.filter((name): name is string => typeof name === "string")
      : lessons.map((lesson) => lesson.location),
  );
  const lastSubject =
    mode === "teaching" && typeof raw.lastSubject === "string" && subjects.some((subject) => subject === raw.lastSubject)
      ? raw.lastSubject
      : null;
  return { lessons, students: sortNames(roster), subjects, locations, lastSubject };
}

function unpack(name: string, active: ScheduleMode, calendars: Record<ScheduleMode, CalendarBook>): Store {
  return withBook(
    {
      version: 2,
      name,
      active,
      lessons: [],
      students: [],
      subjects: [],
      locations: [],
      lastSubject: null,
      parked: calendars,
    },
    calendars[active],
  );
}

export function normalizeStore(input: unknown): Store | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as {
    name?: unknown;
    active?: unknown;
    calendars?: unknown;
    profile?: { name?: unknown; mode?: unknown };
    lessons?: unknown;
    students?: unknown;
    subjects?: unknown;
    locations?: unknown;
    lastSubject?: unknown;
  };
  if (raw.calendars && typeof raw.calendars === "object" && isMode(raw.active)) {
    const books = raw.calendars as Partial<Record<ScheduleMode, unknown>>;
    const calendars = emptyParked();
    for (const mode of MODES) calendars[mode] = readBook(books[mode], mode);
    return unpack(readName(raw.name), raw.active, calendars);
  }
  const legacyMode = raw.profile && isMode(raw.profile.mode) ? raw.profile.mode : null;
  if (!legacyMode) return null;
  const calendars = emptyParked();
  calendars[legacyMode] = readBook(raw, legacyMode);
  return unpack(readName(raw.profile?.name), legacyMode, calendars);
}

export function lessonCount(store: Store): number {
  return MODES.reduce((sum, mode) => {
    const book = store.active === mode ? bookOf(store) : store.parked[mode];
    return sum + book.lessons.length;
  }, 0);
}

export function loadStore(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      revision = null;
      return emptyStore();
    }
    const parsed = JSON.parse(raw) as { updatedAt?: unknown };
    const store = normalizeStore(parsed);
    if (!store) {
      revision = null;
      return emptyStore();
    }
    revision = parseRevision(parsed.updatedAt);
    return store;
  } catch {
    revision = null;
    return emptyStore();
  }
}

function persisted(store: Store) {
  if (!store.active) return null;
  return {
    version: 2 as const,
    name: store.name,
    active: store.active,
    calendars: { ...store.parked, [store.active]: bookOf(store) },
  };
}

function writeSchedule(store: Store, updatedAt: string | null) {
  const payload = persisted(store);
  if (!payload) return;
  localStorage.setItem(KEY, JSON.stringify(updatedAt ? { ...payload, updatedAt } : payload));
  revision = updatedAt;
}

export function saveStore(store: Store): boolean {
  const payload = persisted(store);
  if (!payload) return false;
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { updatedAt?: unknown };
      const previous = normalizeStore(parsed);
      if (previous && JSON.stringify(persisted(previous)) === JSON.stringify(payload)) {
        const stamp = parseRevision(parsed.updatedAt);
        revision = stamp;
        const canonical = JSON.stringify(stamp ? { ...payload, updatedAt: stamp } : payload);
        if (raw !== canonical) localStorage.setItem(KEY, canonical);
        return false;
      }
    } catch {
      // The stored schedule is unreadable, so the next write replaces it.
    }
  }
  writeSchedule(store, new Date().toISOString());
  return true;
}

export function stampSchedule(store: Store): string {
  if (revision) return revision;
  const updatedAt = new Date().toISOString();
  writeSchedule(store, updatedAt);
  return updatedAt;
}

export function adoptSchedule(store: Store, updatedAt: string) {
  writeSchedule(store, parseRevision(updatedAt));
}

export function readStoredSchedule(): unknown | null {
  const raw = localStorage.getItem(KEY);
  if (!raw || raw.length > 1_000_000) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function storeToJson(store: Store): string {
  const payload = persisted(store);
  if (!payload) return JSON.stringify(store, null, 2);
  return JSON.stringify(revision ? { ...payload, updatedAt: revision } : payload, null, 2);
}
