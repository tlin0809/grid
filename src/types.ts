export const TEACHING_SUBJECTS = ["Piano", "English"] as const;

export const TEACHING_LOCATIONS = ["At home", "Home visit"] as const;

export const REPEAT_OPTIONS = [
  { value: "1", label: "Every 1 week" },
  { value: "2", label: "Every 2 weeks" },
  { value: "never", label: "Never" },
] as const;

export type ScheduleMode = "school" | "teaching" | "life";

export type RepeatMode = (typeof REPEAT_OPTIONS)[number]["value"];

export type CalendarView = "day" | "week" | "month";

export interface Lesson {
  id: string;
  students: string[];
  subject: string;
  date: string;
  start: string;
  end: string;
  location: string;
  repeat: RepeatMode;
  seriesId: string | null;
}

export interface Draft {
  students: string[];
  subject: string;
  date: string;
  start: string;
  end: string;
  location: string;
  repeat: RepeatMode;
}

export interface CalendarBook {
  lessons: Lesson[];
  students: string[];
  subjects: string[];
  locations: string[];
  lastSubject: string | null;
}

export interface Store {
  version: 2;
  name: string;
  active: ScheduleMode | null;
  lessons: Lesson[];
  students: string[];
  subjects: string[];
  locations: string[];
  lastSubject: string | null;
  parked: Record<ScheduleMode, CalendarBook>;
}
