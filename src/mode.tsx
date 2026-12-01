import { createContext, useContext, type ReactNode } from "react";
import { modeCopy, type ModeCopy } from "./copy";
import type { ScheduleMode } from "./types";

const ScheduleModeContext = createContext<ScheduleMode | null>(null);

export function ScheduleModeProvider({ mode, children }: { mode: ScheduleMode; children: ReactNode }) {
  return <ScheduleModeContext.Provider value={mode}>{children}</ScheduleModeContext.Provider>;
}

export function useModeCopy(): ModeCopy {
  const mode = useContext(ScheduleModeContext);
  if (!mode) throw new Error("Schedule mode is missing");
  return modeCopy(mode);
}
