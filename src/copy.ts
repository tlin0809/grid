import type { ScheduleMode } from "./types";

export interface ModeCopy {
  entry: string;
  entryCap: string;
  entries: string;
  indefinite: string;
  people: string;
  addPerson: string;
  needPerson: string;
  remembered: (count: number) => string;
  hasSubject: boolean;
  singlePerson: boolean;
}

export function modeName(mode: ScheduleMode): string {
  if (mode === "school") return "school";
  if (mode === "teaching") return "teaching";
  return "life";
}

export function appTitle(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!trimmed) return "Grid";
  return `${trimmed}'s Grid`;
}

export function modeCopy(mode: ScheduleMode): ModeCopy {
  if (mode === "teaching") {
    return {
      entry: "lesson",
      entryCap: "Lesson",
      entries: "lessons",
      indefinite: "a lesson",
      people: "Students",
      addPerson: "Add a student",
      needPerson: "Add at least one student.",
      remembered: (count) =>
        `${count === 1 ? "New student" : "New students"} — remembered after you add the lesson.`,
      hasSubject: true,
      singlePerson: false,
    };
  }
  if (mode === "school") {
    return {
      entry: "class",
      entryCap: "Class",
      entries: "classes",
      indefinite: "a class",
      people: "Class",
      addPerson: "Add a class",
      needPerson: "Add a class.",
      remembered: () => "New class — remembered after you add the class.",
      hasSubject: false,
      singlePerson: true,
    };
  }
  return {
    entry: "event",
    entryCap: "Event",
    entries: "events",
    indefinite: "an event",
    people: "Event",
    addPerson: "Add an event",
    needPerson: "Add an event.",
    remembered: () => "New event — remembered after you add the event.",
    hasSubject: false,
    singlePerson: true,
  };
}
