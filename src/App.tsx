import { useEffect, useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { authRedirectFailed, clearAuthRedirect, pushCurrent, reconcile, schedulePush, watchAccount } from "./account";
import { Account } from "./components/Account";
import { Composer } from "./components/Composer";
import { DayView } from "./components/DayView";
import { LessonFace } from "./components/LessonCard";
import { MonthView } from "./components/MonthView";
import { Rail } from "./components/Rail";
import { WeekView } from "./components/WeekView";
import { BrandMark, CalendarIcon, Chevron, PlusIcon } from "./components/icons";
import { addDaysISO, addMonthsISO, formatDayTitle, formatMonthYear, formatShort, formatWeekTitle, startOfMonthISO, todayISO } from "./dates";
import { appTitle, modeCopy, modeName } from "./copy";
import { ScheduleModeProvider } from "./mode";
import { canonicalNames, formatStudents, lessonLabel, repeatDates, shiftLesson } from "./schedule";
import {
  canonicalLocation,
  canonicalSubject,
  isPresetLocation,
  isPresetSubject,
  loadStore,
  rememberIncoming,
  rememberLocation,
  rememberSubject,
  saveStore,
  switchCalendar,
} from "./storage";
import { formatRange } from "./time";
import { type CalendarView, type Draft, type Lesson, type ScheduleMode, type Store } from "./types";
import { cx } from "./cx";
import { Setup } from "./components/Setup";

const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

function blankDraft(date: string, subject: string): Draft {
  return { students: [], subject, date, start: "14:00", end: "15:00", location: "", repeat: "never" };
}

export function App() {
  const [data, setData] = useState<Store>(() => loadStore());
  const [view, setView] = useState<CalendarView>("week");
  const [focus, setFocus] = useState(todayISO);
  const [panelMonth, setPanelMonth] = useState(() => startOfMonthISO(todayISO()));
  const [miniOpen, setMiniOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [composer, setComposer] = useState<null | { mode: "create" | "edit"; lessonId?: string; draft: Draft; key: number }>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [justSavedId, setJustSavedId] = useState<string | null>(null);
  const today = todayISO();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const marked = useMemo(() => new Set(data.lessons.map((lesson) => lesson.date)), [data.lessons]);
  const activeLesson = data.lessons.find((lesson) => `lesson:${lesson.id}` === activeId) ?? null;

  useEffect(() => {
    if (!data.active) return;
    if (saveStore(data)) schedulePush();
  }, [data]);

  useEffect(() => {
    const failed = authRedirectFailed();
    if (failed) setToast("This sign-in link did not work. Request a new one on this device.");
    const stop = watchAccount((email, sync) => {
      clearAuthRedirect();
      setAccountEmail(email);
      if (!email || !sync) return;
      void reconcile()
        .then((result) => {
          if (result.action === "pull" && result.store) {
            setData(result.store);
            setToast("Schedule updated from your account.");
            return;
          }
          if (result.action === "push") setToast("Schedule saved to your account.");
        })
        .catch(() => setToast("Saved on this device. Sync did not reach your account."));
    });
    function onHide() {
      if (document.visibilityState === "hidden") {
        void pushCurrent().catch(() => setToast("Saved on this device. Sync did not reach your account."));
      }
    }
    document.addEventListener("visibilitychange", onHide);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  useEffect(() => {
    document.title = appTitle(data.name);
  }, [data.name]);

  useEffect(() => {
    setPanelMonth(startOfMonthISO(focus));
  }, [focus]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!justSavedId) return;
    const timer = window.setTimeout(() => setJustSavedId(null), 1800);
    const node = document.querySelector(`[data-lesson="${CSS.escape(justSavedId)}"]`);
    node?.scrollIntoView({ block: "nearest", inline: "nearest" });
    return () => window.clearTimeout(timer);
  }, [justSavedId, view]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const typing =
        target !== null &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if (event.key === "Escape") {
        setMiniOpen(false);
        setComposer(null);
        if (accountOpen) {
          setAccountOpen(false);
          return;
        }
        if (data.active) setSettingsOpen(false);
        return;
      }
      if (typing || composer || settingsOpen || accountOpen) return;
      if (event.key === "n" || event.key === "N") {
        event.preventDefault();
        openCreate();
      } else if (event.key === "t" || event.key === "T") {
        setFocus(todayISO());
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        shift(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        shift(1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function shift(direction: -1 | 1) {
    setFocus((current) => {
      if (view === "day") return addDaysISO(current, direction);
      if (view === "week") return addDaysISO(current, direction * 7);
      return addMonthsISO(current, direction);
    });
  }

  function rememberedSubject(): string {
    return data.lastSubject && data.subjects.includes(data.lastSubject) ? data.lastSubject : "";
  }

  function applySetup(name: string, mode: ScheduleMode) {
    const previous = data.active;
    setSettingsOpen(false);
    setComposer(null);
    setData((current) => switchCalendar(current, name, mode));
    if (previous && previous !== mode) {
      setToast(`Switched to the ${modeName(mode)} calendar. Your ${modeName(previous)} calendar stays saved.`);
    }
  }

  function openCreate(date = focus) {
    if (!data.active) return;
    setFocus(date);
    setComposer({ mode: "create", draft: blankDraft(date, rememberedSubject()), key: Date.now() });
  }

  function openEdit(lesson: Lesson) {
    setComposer({
      mode: "edit",
      lessonId: lesson.id,
      key: Date.now(),
      draft: {
        students: lesson.students,
        subject: lesson.subject,
        date: lesson.date,
        start: lesson.start,
        end: lesson.end,
        location: lesson.location,
        repeat: lesson.repeat,
      },
    });
  }

  function replaceLesson(next: Lesson) {
    setData((current) => ({
      ...current,
      lessons: current.lessons.map((lesson) => (lesson.id === next.id ? next : lesson)),
    }));
  }

  function saveDraft(draft: Draft, lessonId?: string) {
    const schedule = data.active;
    if (!schedule) return;
    const named = canonicalNames(data.students, draft.students);
    const students = schedule === "teaching" ? named : named.slice(0, 1);
    const subject = schedule === "teaching" ? canonicalSubject(draft.subject, data.subjects) : "";
    const location = canonicalLocation(draft.location, data.locations);
    if (students.length === 0 || (schedule === "teaching" && !subject)) return;
    const existing = lessonId ? data.lessons.find((item) => item.id === lessonId) : undefined;
    const turningOn = draft.repeat !== "never" && !existing?.seriesId;
    const seriesId = draft.repeat === "never" ? null : existing?.seriesId ?? crypto.randomUUID();
    const lesson: Lesson = {
      id: lessonId ?? crypto.randomUUID(),
      students,
      subject,
      date: draft.date,
      start: draft.start,
      end: draft.end,
      location,
      repeat: draft.repeat,
      seriesId,
    };
    const cutoff = existing?.date ?? lesson.date;
    setData((current) => {
      let lessons = lessonId
        ? current.lessons.map((item) => (item.id === lessonId ? lesson : item))
        : [...current.lessons, lesson];
      if (draft.repeat === "never" && existing?.seriesId) {
        lessons = lessons.filter((item) => item.id === lesson.id || item.seriesId !== existing.seriesId || item.date <= cutoff);
      } else if (turningOn) {
        const copies = repeatDates(lesson.date, draft.repeat)
          .filter((date) => date !== lesson.date)
          .map((date) => ({ ...lesson, id: crypto.randomUUID(), date }));
        lessons = [...lessons, ...copies];
      }
      const keptOnThisClass = new Set((existing?.students ?? []).map((name) => name.toLowerCase()));
      const keptSubject = new Set(existing?.subject ? [existing.subject.toLowerCase()] : []);
      const keptLocation = new Set(existing?.location ? [existing.location.toLowerCase()] : []);
      return {
        ...current,
        lessons,
        students: rememberIncoming(current.students, students, keptOnThisClass),
        subjects: current.active === "teaching" ? rememberSubject(current.subjects, subject, keptSubject) : current.subjects,
        locations: rememberLocation(current.locations, location, keptLocation),
        lastSubject: current.active === "teaching" ? subject : current.lastSubject,
      };
    });
    const copy = modeCopy(schedule);
    setJustSavedId(lesson.id);
    setFocus(lesson.date);
    if (!lessonId) setView("week");
    setComposer(null);
    setToast(lessonId ? `${copy.entryCap} updated.` : `${copy.entryCap} added.`);
  }

  function deleteLesson(id: string) {
    const lesson = data.lessons.find((item) => item.id === id);
    setData((current) => ({ ...current, lessons: current.lessons.filter((item) => item.id !== id) }));
    setComposer(null);
    const copy = data.active ? modeCopy(data.active) : null;
    setToast(lesson && copy ? `Deleted the ${copy.entry} for ${formatStudents(lesson.students)}.` : "Deleted.");
  }

  function removeSubject(name: string) {
    if (isPresetSubject(name)) return;
    setData((current) => ({
      ...current,
      subjects: current.subjects.filter((subject) => subject.toLowerCase() !== name.toLowerCase()),
      lastSubject: current.lastSubject?.toLowerCase() === name.toLowerCase() ? null : current.lastSubject,
    }));
  }

  function removeLocation(name: string) {
    if (isPresetLocation(name)) return;
    setData((current) => ({
      ...current,
      locations: current.locations.filter((item) => item.toLowerCase() !== name.toLowerCase()),
    }));
  }

  function removeStudent(name: string) {
    setData((current) => ({
      ...current,
      students: current.students.filter((student) => student.toLowerCase() !== name.toLowerCase()),
    }));
  }

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    if (!event.over) return;
    const lesson = data.lessons.find((item) => `lesson:${item.id}` === String(event.active.id));
    if (!lesson) return;
    const overId = String(event.over.id);
    if (overId.startsWith("date:")) {
      const date = overId.slice("date:".length);
      if (date === lesson.date) return;
      replaceLesson({ ...lesson, date });
      setFocus(date);
      setToast(`Moved ${formatStudents(lesson.students)} to ${formatShort(date)}.`);
      return;
    }
    if (overId.startsWith("time:")) {
      const start = overId.slice("time:".length);
      const next = shiftLesson(lesson, start);
      if (!next) {
        setToast("That time runs too late in the day.");
        return;
      }
      if (next.start === lesson.start) return;
      replaceLesson(next);
      setToast(`Moved ${formatStudents(lesson.students)} to ${formatRange(next.start, next.end)}.`);
    }
  }

  const title = view === "day" ? formatDayTitle(focus) : view === "week" ? formatWeekTitle(focus) : formatMonthYear(focus);
  const previousLabel = view === "day" ? "Previous day" : view === "week" ? "Previous week" : "Previous month";
  const nextLabel = view === "day" ? "Next day" : view === "week" ? "Next week" : "Next month";

  if (!data.active) {
    return (
      <div className="app">
        <header className="topbar">
          <div className="brand">
            <BrandMark />
            <h1>Grid</h1>
          </div>
          <button type="button" className="ghost" onClick={() => setAccountOpen(true)}>
            {accountEmail ? "Account" : "Sign in"}
          </button>
        </header>
        <Setup onComplete={applySetup} />
        {accountOpen ? <Account email={accountEmail} onClose={() => setAccountOpen(false)} /> : null}
        {toast ? (
          <div className="toast" role="status">
            {toast}
          </div>
        ) : null}
      </div>
    );
  }

  const active = data.active;
  const copy = modeCopy(active);

  return (
    <ScheduleModeProvider mode={active}>
    <div className={cx("app", miniOpen && "is-mini-open", Boolean(activeId) && "is-dragging")}>
      <header className="topbar">
        <div className="brand">
          <button type="button" className="brand__button" aria-label="Edit name and calendar" onClick={() => setSettingsOpen(true)}>
            <BrandMark />
          </button>
          <h1>{appTitle(data.name)}</h1>
        </div>
        <div className="nav">
          <button type="button" className="icon-button" aria-label={previousLabel} onClick={() => shift(-1)}>
            <Chevron dir="left" />
          </button>
          <button type="button" className="today-button" onClick={() => setFocus(today)}>
            Today
          </button>
          <button type="button" className="icon-button" aria-label={nextLabel} onClick={() => shift(1)}>
            <Chevron dir="right" />
          </button>
        </div>
        <h2 className="range-title">{title}</h2>
        <div className="top-actions">
          <button type="button" className="ghost" onClick={() => setAccountOpen(true)}>
            {accountEmail ? "Account" : "Sign in"}
          </button>
          <button type="button" className="icon-button cal-toggle" aria-label="Open calendar" aria-expanded={miniOpen} onClick={() => setMiniOpen((open) => !open)}>
            <CalendarIcon />
          </button>
          <div className="view-switch" role="radiogroup" aria-label="Calendar view">
            {(["day", "week", "month"] as const).map((item) => (
              <button key={item} type="button" role="radio" aria-checked={view === item} onClick={() => setView(item)}>
                {item === "day" ? "Day" : item === "week" ? "Week" : "Month"}
              </button>
            ))}
          </div>
          <button type="button" className="primary" onClick={() => openCreate()}>
            <PlusIcon />
            New {copy.entry}
          </button>
        </div>
      </header>
      <div className="workspace">
        {miniOpen ? <button type="button" className="rail-backdrop" aria-label="Close calendar" onClick={() => setMiniOpen(false)} /> : null}
        <aside className={cx("rail", miniOpen && "is-open")}>
          <Rail
            month={panelMonth}
            onMonthChange={(iso) => setPanelMonth(startOfMonthISO(iso))}
            selected={focus}
            onSelect={(iso) => {
              setFocus(iso);
              setMiniOpen(false);
            }}
            marked={marked}
            today={today}
            store={data}
            accountEmail={accountEmail}
            onRestore={(store) => {
              setComposer(null);
              setSettingsOpen(false);
              setData(store);
              setToast("Schedule restored.");
            }}
            onMessage={setToast}
          />
        </aside>
        <main className="stage" data-view={view}>
          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={onDragStart}
            onDragCancel={() => setActiveId(null)}
            onDragEnd={onDragEnd}
          >
            {view === "week" ? (
              <WeekView
                focus={focus}
                lessons={data.lessons}
                today={today}
                justSavedId={justSavedId}
                draggingDate={activeLesson?.date ?? null}
                onEdit={openEdit}
                onCreate={openCreate}
              />
            ) : null}
            {view === "day" ? (
              <DayView
                focus={focus}
                lessons={data.lessons}
                today={today}
                justSavedId={justSavedId}
                draggingStart={activeLesson?.start ?? null}
                onEdit={openEdit}
              />
            ) : null}
            {view === "month" ? (
              <MonthView
                focus={focus}
                lessons={data.lessons}
                today={today}
                justSavedId={justSavedId}
                draggingDate={activeLesson?.date ?? null}
                onEdit={openEdit}
                onOpenDay={(iso) => {
                  setFocus(iso);
                  setView("day");
                }}
              />
            ) : null}
            <DragOverlay>
              {activeLesson ? <LessonFace lesson={activeLesson} overlay /> : null}
            </DragOverlay>
          </DndContext>
        </main>
      </div>
      {composer ? (
        <Composer
          key={composer.key}
          mode={composer.mode}
          schedule={active}
          initial={composer.draft}
          students={data.students}
          subjects={data.subjects}
          locations={data.locations}
          lessons={data.lessons}
          editingId={composer.lessonId}
          onRemoveSubject={removeSubject}
          onRemoveLocation={removeLocation}
          onRemoveStudent={removeStudent}
          onCancel={() => setComposer(null)}
          onSave={(draft) => saveDraft(draft, composer.lessonId)}
          onDelete={composer.lessonId ? () => deleteLesson(composer.lessonId!) : undefined}
        />
      ) : null}
      {settingsOpen ? (
        <Setup initialName={data.name} currentMode={active} onCancel={() => setSettingsOpen(false)} onComplete={applySetup} />
      ) : null}
      {accountOpen ? <Account email={accountEmail} onClose={() => setAccountOpen(false)} /> : null}
      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
      <span className="sr-only" aria-live="polite">
        {activeLesson ? lessonLabel(activeLesson) : ""}
      </span>
    </div>
    </ScheduleModeProvider>
  );
}
