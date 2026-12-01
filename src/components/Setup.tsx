import { useState } from "react";
import type { FormEvent } from "react";
import { modeName } from "../copy";
import type { ScheduleMode } from "../types";
import { cx } from "../cx";

const CHOICES: { id: ScheduleMode; label: string }[] = [
  { id: "school", label: "School" },
  { id: "teaching", label: "Teaching" },
  { id: "life", label: "Life" },
];

export function Setup({
  initialName = "",
  currentMode = null,
  onCancel,
  onComplete,
}: {
  initialName?: string;
  currentMode?: ScheduleMode | null;
  onCancel?: () => void;
  onComplete: (name: string, mode: ScheduleMode) => void;
}) {
  const [name, setName] = useState(initialName);
  const [mode, setMode] = useState<ScheduleMode | null>(currentMode);
  const [confirming, setConfirming] = useState(false);
  const editing = currentMode !== null;
  const switching = editing && mode !== null && mode !== currentMode;

  function choose(next: ScheduleMode) {
    setMode(next);
    setConfirming(false);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!mode) return;
    if (switching && !confirming) {
      setConfirming(true);
      return;
    }
    onComplete(name, mode);
  }

  return (
    <div className="modal-root">
      <div className="modal-backdrop" onClick={onCancel} />
      <form className="composer setup" role="dialog" aria-modal="true" aria-labelledby="setup-title" onSubmit={save}>
        <header className="composer__header">
          <div>
            <h2 id="setup-title">{editing ? "Name and calendar" : "Set up Grid"}</h2>
            <p>
              {editing
                ? "Each calendar stays saved in this browser."
                : "Saved in this browser. You can switch calendars later, and each one stays saved."}
            </p>
          </div>
          {onCancel ? (
            <button type="button" className="composer__close" onClick={onCancel} aria-label="Close">
              ×
            </button>
          ) : null}
        </header>
        <section className="field">
          <h3 className="field__title">
            <span>1</span>Who is this for?
          </h3>
          <div className="student-add">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Name"
              aria-label="Who is this for?"
              maxLength={60}
              autoFocus
              autoCapitalize="words"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        </section>
        <section className="field">
          <h3 className="field__title">
            <span>2</span>What are you using this for?
          </h3>
          <div className="setup-choices" role="radiogroup" aria-label="What are you using this for?">
            {CHOICES.map((choice) => (
              <button
                key={choice.id}
                type="button"
                role="radio"
                aria-checked={mode === choice.id}
                className={cx("setup-choice", mode === choice.id && "is-on")}
                onClick={() => choose(choice.id)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </section>
        {confirming && currentMode && mode ? (
          <p className="setup-confirm">
            Your {modeName(currentMode)} calendar stays saved. Switch to the {modeName(mode)} calendar?
          </p>
        ) : null}
        <footer className="composer__footer">
          {confirming ? (
            <button type="button" className="ghost" onClick={() => setConfirming(false)}>
              Back
            </button>
          ) : (
            <span />
          )}
          <div className="composer__actions">
            <button type="submit" className="primary" disabled={!mode}>
              {confirming ? "Switch" : editing ? "Save" : "Continue"}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}
