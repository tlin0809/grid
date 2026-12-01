import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { MiniCalendar } from "./MiniCalendar";
import { TrashIcon } from "./icons";
import { REPEAT_OPTIONS, type Draft, type Lesson, type RepeatMode, type ScheduleMode } from "../types";
import { startOfMonthISO, todayISO } from "../dates";
import { subjectColor } from "../colors";
import { modeCopy } from "../copy";
import { canonicalNames, formatStudents, lessonLabel, overlaps, parseStudentNames } from "../schedule";
import { canonicalLocation, canonicalSubject, isPresetLocation, isPresetSubject, locationOptions } from "../storage";
import { DAY_LAST_END, DAY_LAST_START, DAY_START, formatTimeLabel, fromMinutes, timeChoices, toMinutes } from "../time";
import { cx } from "../cx";

const DURATIONS = [
  { label: "30 min", minutes: 30 },
  { label: "45 min", minutes: 45 },
  { label: "1 hour", minutes: 60 },
  { label: "1.5 hr", minutes: 90 },
  { label: "2 hr", minutes: 120 },
];

function subjectStyle(subject: string): CSSProperties {
  return { "--subject": subjectColor(subject) } as CSSProperties;
}

function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function singleLabel(value: string): string[] {
  const name = value.trim().replace(/\s+/g, " ");
  return name ? [name] : [];
}

function MemoryChip({
  listId,
  name,
  selected,
  locked,
  clearable,
  entry,
  ignoreClick,
  chipClass,
  style,
  onToggle,
}: {
  listId: string;
  name: string;
  selected: boolean;
  locked: boolean;
  clearable: boolean;
  entry: string;
  ignoreClick: { current: boolean };
  chipClass?: string;
  style?: CSSProperties;
  onToggle: (name: string) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `${listId}:${name}`,
    data: { name },
    disabled: locked,
  });
  return (
    <span className={cx("chip", chipClass, selected && "is-on", isDragging && "is-dragging")} style={style}>
      <button
        ref={setNodeRef}
        type="button"
        {...listeners}
        {...attributes}
        aria-pressed={selected}
        onClick={() => {
          if (ignoreClick.current) {
            ignoreClick.current = false;
            return;
          }
          onToggle(name);
        }}
      >
        {name}
      </button>
      {clearable && selected ? (
        <button type="button" className="chip__x" aria-label={`Remove ${name} from this ${entry}`} onClick={() => onToggle(name)}>
          ×
        </button>
      ) : null}
    </span>
  );
}

function MemoryTrash({ id, hidden }: { id: string; hidden: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={cx("student-trash", hidden && "is-hidden", isOver && "is-over")}>
      <TrashIcon />
    </div>
  );
}

function MemoryList({
  listId,
  items,
  selected,
  locked,
  clearable,
  entry,
  ariaLabel,
  chipClass,
  chipStyle,
  leading,
  onToggle,
  onRemove,
}: {
  listId: string;
  items: string[];
  selected: string[];
  locked: (name: string) => boolean;
  clearable: boolean;
  entry: string;
  ariaLabel: string;
  chipClass?: string;
  chipStyle?: (name: string) => CSSProperties;
  leading?: ReactNode;
  onToggle: (name: string) => void;
  onRemove: (name: string) => void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const ignoreClick = useRef(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { delay: 420, tolerance: 8 } }));
  const canDelete = items.some((name) => !locked(name));
  if (items.length === 0 && !leading) return null;

  function onDragStart(event: DragStartEvent) {
    ignoreClick.current = true;
    setDragging(String(event.active.data.current?.name ?? ""));
  }

  function release() {
    setDragging(null);
    window.setTimeout(() => {
      ignoreClick.current = false;
    }, 300);
  }

  function onDragEnd(event: DragEndEvent) {
    const name = String(event.active.data.current?.name ?? "");
    release();
    if (event.over?.id === `trash:${listId}` && name && !locked(name)) onRemove(name);
  }

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragCancel={release} onDragEnd={onDragEnd}>
      <div className={cx("student-memory", dragging && "is-armed")}>
        <div className="chip-list" aria-label={ariaLabel}>
          {leading}
          {items.map((name) => (
            <MemoryChip
              key={name}
              listId={listId}
              name={name}
              selected={selected.some((item) => sameName(item, name))}
              locked={locked(name)}
              clearable={clearable}
              entry={entry}
              ignoreClick={ignoreClick}
              chipClass={chipClass}
              style={chipStyle?.(name)}
              onToggle={onToggle}
            />
          ))}
        </div>
        {canDelete ? <MemoryTrash id={`trash:${listId}`} hidden={!dragging} /> : null}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging ? <span className="chip memory-chip--overlay">{dragging}</span> : null}
      </DragOverlay>
    </DndContext>
  );
}

export function Composer({
  mode,
  schedule,
  initial,
  students,
  subjects,
  locations,
  lessons,
  editingId,
  onRemoveSubject,
  onRemoveStudent,
  onRemoveLocation,
  onCancel,
  onSave,
  onDelete,
}: {
  mode: "create" | "edit";
  schedule: ScheduleMode;
  initial: Draft;
  students: string[];
  subjects: string[];
  locations: string[];
  lessons: Lesson[];
  editingId?: string;
  onRemoveSubject: (name: string) => void;
  onRemoveStudent: (name: string) => void;
  onRemoveLocation: (name: string) => void;
  onCancel: () => void;
  onSave: (draft: Draft) => void;
  onDelete?: () => void;
}) {
  const copy = modeCopy(schedule);
  const [picked, setPicked] = useState(() => (copy.singlePerson ? initial.students.slice(0, 1) : initial.students));
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState(initial.subject);
  const [date, setDate] = useState(initial.date);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [location, setLocation] = useState(initial.location);
  const [locationQuery, setLocationQuery] = useState("");
  const [repeat, setRepeat] = useState<RepeatMode>(initial.repeat);
  const [calMonth, setCalMonth] = useState(() => startOfMonthISO(initial.date));
  const [adding, setAdding] = useState(false);
  const [draftSubject, setDraftSubject] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const personRef = useRef<HTMLInputElement>(null);
  const today = todayISO();
  const dateStep = copy.hasSubject ? 3 : 2;
  const timeStep = copy.hasSubject ? 4 : 3;
  const locationStep = copy.hasSubject ? 5 : 4;
  const placeChoices = locationOptions(schedule, locations);

  useEffect(() => {
    if (students.length === 0 && initial.students.length === 0) personRef.current?.focus();
  }, [students.length, initial.students.length]);

  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDelete(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  const marked = useMemo(() => new Set(lessons.map((lesson) => lesson.date)), [lessons]);
  const typed = copy.singlePerson ? singleLabel(query) : parseStudentNames(query);
  const needle = query.trim().toLowerCase();
  const remembered = students.filter((name) => needle.length === 0 || name.toLowerCase().includes(needle));
  const selectedOnly = picked.filter(
    (name) => !students.some((item) => sameName(item, name)) && (needle.length === 0 || name.toLowerCase().includes(needle)),
  );
  const pendingNew = typed.filter(
    (part) => !students.some((name) => sameName(name, part)) && !picked.some((name) => sameName(name, part)),
  );
  const starts = timeChoices(DAY_START, DAY_LAST_START, 15);
  const ends = timeChoices(Math.min(DAY_LAST_END, toMinutes(start) + 15), DAY_LAST_END, 15);
  const duration = toMinutes(end) - toMinutes(start);
  const classStudents = canonicalNames(
    students,
    copy.singlePerson ? (typed.length > 0 ? typed : picked) : [...picked, ...typed],
  ).slice(0, copy.singlePerson ? 1 : undefined);
  const personError = attempted && classStudents.length === 0 ? copy.needPerson : "";
  const subjectError = attempted && copy.hasSubject && !subject ? "Choose a subject." : "";
  const pendingSubject = subject && !subjects.some((name) => sameName(name, subject)) ? subject : "";
  const pendingLocation = location && !placeChoices.some((name) => sameName(name, location)) ? location : "";
  const clashes = lessons.filter((lesson) => overlaps({ date, start, end }, lesson, editingId));
  const ready = classStudents.length > 0 && (!copy.hasSubject || Boolean(subject));

  function changeStart(next: string) {
    const currentDuration = Math.max(15, toMinutes(end) - toMinutes(start));
    let nextEnd = toMinutes(next) + currentDuration;
    if (nextEnd > DAY_LAST_END) nextEnd = Math.min(DAY_LAST_END, toMinutes(next) + 60);
    if (nextEnd <= toMinutes(next)) nextEnd = Math.min(DAY_LAST_END, toMinutes(next) + 15);
    setStart(next);
    setEnd(fromMinutes(nextEnd));
  }

  function commitSubject() {
    const created = canonicalSubject(draftSubject, subjects);
    if (!created) return;
    setSubject(created);
    setDraftSubject("");
    setAdding(false);
  }

  function commitLocation() {
    const created = canonicalLocation(locationQuery, locations);
    if (!created) return;
    setLocation(created);
    setLocationQuery("");
  }

  function addTyped() {
    const incoming = copy.singlePerson ? singleLabel(query) : parseStudentNames(query);
    if (incoming.length === 0) return;
    setPicked((current) => canonicalNames(students, copy.singlePerson ? incoming : [...current, ...incoming]));
    setQuery("");
  }

  function removePicked(name: string) {
    setPicked((current) => current.filter((item) => !sameName(item, name)));
  }

  function togglePicked(name: string) {
    if (picked.some((item) => sameName(item, name))) {
      removePicked(name);
      return;
    }
    setPicked((current) => canonicalNames(students, copy.singlePerson ? [name] : [...current, name]));
  }

  function toggleLocation(name: string) {
    setLocation((current) => (sameName(current, name) ? "" : name));
  }

  function save(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    const pending = copy.singlePerson ? singleLabel(query) : parseStudentNames(query);
    const nextStudents = canonicalNames(students, copy.singlePerson ? (pending.length > 0 ? pending : picked) : [...picked, ...pending]).slice(
      0,
      copy.singlePerson ? 1 : undefined,
    );
    const nextSubject = copy.hasSubject ? canonicalSubject(subject, subjects) : "";
    if (nextStudents.length === 0 || (copy.hasSubject && !nextSubject) || toMinutes(end) <= toMinutes(start)) return;
    onSave({
      students: nextStudents,
      subject: nextSubject,
      date,
      start,
      end,
      location: canonicalLocation(location, locations),
      repeat,
    });
  }

  return (
    <div className="modal-root">
      <div className="modal-backdrop" />
      <form className="composer" role="dialog" aria-modal="true" aria-labelledby="composer-title" onSubmit={save}>
        <header className="composer__header">
          <div>
            <h2 id="composer-title">{mode === "edit" ? `Edit ${copy.entry}` : `New ${copy.entry}`}</h2>
            <p>{mode === "edit" ? `Update this ${copy.entry}, then save.` : "It is added to the week of the date you pick."}</p>
          </div>
          <button type="button" className="composer__close" onClick={onCancel} aria-label="Close">
            ×
          </button>
        </header>

        <section className="field">
          <h3 className="field__title">
            <span>1</span>
            {copy.people}
          </h3>
          <div className="student-add">
            <input
              ref={personRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy.addPerson}
              aria-label={copy.addPerson}
              maxLength={copy.singlePerson ? 60 : 240}
              autoCapitalize="words"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.stopPropagation();
                  addTyped();
                }
              }}
            />
            <button type="button" onClick={addTyped} disabled={typed.length === 0}>
              Add
            </button>
          </div>
          {personError ? <p className="field-error">{personError}</p> : null}
          {pendingNew.length > 0 ? <p className="field-note">{copy.remembered(pendingNew.length)}</p> : null}
          <MemoryList
            listId="people"
            items={remembered}
            selected={picked}
            locked={() => false}
            clearable
            entry={copy.entry}
            ariaLabel={`Remembered ${copy.people}`}
            onToggle={togglePicked}
            onRemove={onRemoveStudent}
            leading={
              selectedOnly.length > 0
                ? selectedOnly.map((name) => (
                    <span key={name} className="chip is-on">
                      <button type="button" className="chip__name" aria-pressed="true" onClick={() => removePicked(name)}>
                        {name}
                      </button>
                      <button type="button" className="chip__x" aria-label={`Remove ${name} from this ${copy.entry}`} onClick={() => removePicked(name)}>
                        ×
                      </button>
                    </span>
                  ))
                : null
            }
          />
        </section>

        {copy.hasSubject ? (
          <section className="field">
            <h3 className="field__title">
              <span>2</span>Subject
            </h3>
            <MemoryList
              listId="subject"
              items={subjects}
              selected={subject ? [subject] : []}
              locked={isPresetSubject}
              clearable={false}
              entry={copy.entry}
              ariaLabel="Remembered subjects"
              chipClass="chip--subject"
              chipStyle={subjectStyle}
              onToggle={setSubject}
              onRemove={onRemoveSubject}
              leading={
                pendingSubject ? (
                  <span className="chip chip--subject is-on" style={subjectStyle(pendingSubject)}>
                    <button type="button" className="chip__name" aria-pressed="true" onClick={() => setSubject("")}>
                      {pendingSubject}
                    </button>
                    <button type="button" className="chip__x" aria-label={`Remove ${pendingSubject} from this ${copy.entry}`} onClick={() => setSubject("")}>
                      ×
                    </button>
                  </span>
                ) : null
              }
            />
            {adding ? (
              <span className="subject-add">
                <input
                  value={draftSubject}
                  onChange={(event) => setDraftSubject(event.target.value)}
                  placeholder="New subject"
                  aria-label="New subject"
                  maxLength={40}
                  autoFocus
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      event.stopPropagation();
                      commitSubject();
                    }
                    if (event.key === "Escape") {
                      event.preventDefault();
                      event.stopPropagation();
                      setAdding(false);
                    }
                  }}
                />
                <button type="button" onClick={commitSubject}>
                  Add
                </button>
              </span>
            ) : (
              <button type="button" className="chip chip--add" onClick={() => setAdding(true)}>
                + Subject
              </button>
            )}
            {pendingSubject ? <p className="field-note">New subject — remembered after you add the lesson.</p> : null}
            {subjectError ? <p className="field-error">{subjectError}</p> : null}
          </section>
        ) : null}

        <section className="field">
          <h3 className="field__title">
            <span>{dateStep}</span>Date
          </h3>
          <MiniCalendar
            size="lg"
            month={calMonth}
            onMonthChange={(iso) => setCalMonth(startOfMonthISO(iso))}
            selected={date}
            onSelect={(iso) => {
              setDate(iso);
              setCalMonth(startOfMonthISO(iso));
            }}
            marked={marked}
            today={today}
          />
        </section>

        <section className="field">
          <h3 className="field__title">
            <span>{timeStep}</span>Time
          </h3>
          <div className="time-row">
            <label>
              <span>Start</span>
              <select value={start} onChange={(event) => changeStart(event.target.value)} aria-label="Start time">
                {starts.map((option) => (
                  <option key={option} value={option}>
                    {formatTimeLabel(option)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>End</span>
              <select value={end} onChange={(event) => setEnd(event.target.value)} aria-label="End time">
                {ends.map((option) => (
                  <option key={option} value={option}>
                    {formatTimeLabel(option)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="duration-list">
            {DURATIONS.map((item) => {
              const disabled = toMinutes(start) + item.minutes > DAY_LAST_END;
              return (
                <button
                  key={item.minutes}
                  type="button"
                  className={cx("duration", duration === item.minutes && "is-on")}
                  disabled={disabled}
                  onClick={() => {
                    setEnd(fromMinutes(toMinutes(start) + item.minutes));
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <div className="time-row repeat-row">
            <label>
              <span>Repeat</span>
              <select value={repeat} onChange={(event) => setRepeat(event.target.value as RepeatMode)} aria-label="Repeat">
                {REPEAT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <section className="field">
          <h3 className="field__title">
            <span>{locationStep}</span>Location
            <em className="field__optional">Optional</em>
          </h3>
          <div className="student-add">
            <input
              value={locationQuery}
              onChange={(event) => setLocationQuery(event.target.value)}
              placeholder="Add a location"
              aria-label="Add a location"
              maxLength={40}
              autoCapitalize="words"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.stopPropagation();
                  commitLocation();
                }
              }}
            />
            <button type="button" onClick={commitLocation} disabled={locationQuery.trim().length === 0}>
              Add
            </button>
          </div>
          {pendingLocation ? (
            <p className="field-note">New location — remembered after you add the {copy.entry}.</p>
          ) : null}
          <MemoryList
            listId="location"
            items={placeChoices}
            selected={location ? [location] : []}
            locked={isPresetLocation}
            clearable
            entry={copy.entry}
            ariaLabel="Remembered locations"
            onToggle={toggleLocation}
            onRemove={onRemoveLocation}
            leading={
              pendingLocation ? (
                <span className="chip is-on">
                  <button type="button" className="chip__name" aria-pressed="true" onClick={() => setLocation("")}>
                    {pendingLocation}
                  </button>
                  <button type="button" className="chip__x" aria-label={`Remove ${pendingLocation} from this ${copy.entry}`} onClick={() => setLocation("")}>
                    ×
                  </button>
                </span>
              ) : null
            }
          />
        </section>

        {clashes.length > 0 ? (
          <p className="overlap">
            Overlaps {clashes.map((lesson) => `${formatStudents(lesson.students)} (${lessonLabel(lesson).split(" | ")[0]})`).join("; ")}. You can still save it.
          </p>
        ) : null}

        <div className="preview">
          <span>On the calendar</span>
          <strong>
            {ready
              ? lessonLabel({ start, end, students: classStudents, subject: copy.hasSubject ? subject : "" })
              : copy.hasSubject
                ? "Students and subject will appear here."
                : `${copy.people} will appear here.`}
          </strong>
          {location ? <em>{location}</em> : null}
        </div>

        <footer className="composer__footer">
          {mode === "edit" && onDelete ? (
            <button type="button" className="danger" onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}>
              {confirmDelete ? "Confirm delete" : `Delete ${copy.entry}`}
            </button>
          ) : (
            <span />
          )}
          <div className="composer__actions">
            <button type="button" className="ghost" onClick={onCancel}>
              Cancel
            </button>
            <button type="submit" className="primary">
              {mode === "edit" ? "Save changes" : `Add ${copy.entry}`}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}
