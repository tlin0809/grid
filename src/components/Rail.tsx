import { useRef, useState } from "react";
import { MiniCalendar } from "./MiniCalendar";
import { normalizeStore, storeToJson } from "../storage";
import type { Store } from "../types";

export function Rail({
  month,
  onMonthChange,
  selected,
  onSelect,
  marked,
  today,
  store,
  accountEmail,
  onRestore,
  onMessage,
}: {
  month: string;
  onMonthChange: (iso: string) => void;
  selected: string;
  onSelect: (iso: string) => void;
  marked: Set<string>;
  today: string;
  store: Store;
  accountEmail: string | null;
  onRestore: (store: Store) => void;
  onMessage: (message: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Store | null>(null);

  function download() {
    const blob = new Blob([storeToJson(store)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "grid.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onMessage("Backup downloaded.");
  }

  return (
    <div className="rail__inner">
      <MiniCalendar
        month={month}
        onMonthChange={onMonthChange}
        selected={selected}
        onSelect={onSelect}
        marked={marked}
        today={today}
      />
      <div className="rail__backup">
        <p>
          {accountEmail
            ? `Signed in as ${accountEmail}. This schedule syncs to your phone, iPad, and laptop.`
            : "Saved in this browser. Sign in with your email to use the same schedule on your phone, iPad, and laptop."}
        </p>
        {pending ? (
          <div className="restore-confirm">
            <p>Replace the calendars on this device with that backup?</p>
            <div className="restore-confirm__actions">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  onRestore(pending);
                  setPending(null);
                }}
              >
                Replace
              </button>
              <button type="button" className="ghost" onClick={() => setPending(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="restore-confirm__actions">
            <button type="button" className="ghost" onClick={download}>
              Download backup
            </button>
            <button type="button" className="ghost" onClick={() => fileRef.current?.click()}>
              Restore backup
            </button>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void file.text().then((text) => {
              try {
                const parsed = normalizeStore(JSON.parse(text));
                if (!parsed?.active) {
                  onMessage("That file is not a Grid backup.");
                  return;
                }
                setPending(parsed);
              } catch {
                onMessage("That file is not a Grid backup.");
              }
            });
          }}
        />
      </div>
    </div>
  );
}
