import { HIDEOUT_MANAGEMENT_MAX_LEVEL } from "@/shared/lib/flea-market/flea-tax";

import { useStoredValue, writeStoredValue } from "./local-storage-value";

import type { ProfileMode } from "@/features/progress-tracker/types";

/**
 * The reader's Hideout Management skill level for the Flea Fee Calculator,
 * saved in this browser, one per game mode (each mode is its own
 * character). The site doesn't track skills anywhere else, so this is the
 * only copy.
 */

/** The storage key for `mode`'s level. */
export function hideoutManagementKey(mode: ProfileMode): string {
  return `tarkovguides.flea-fee-hideout-management.${mode}`;
}

/** A stored level as a whole number from 0 to the max; anything unreadable counts as 0. */
export function parseHideoutManagementLevel(raw: string): number {
  if (!/^\d+$/.test(raw)) return 0;
  return Math.min(HIDEOUT_MANAGEMENT_MAX_LEVEL, Number(raw));
}

/** Saves `mode`'s level, clamped to 0 to the max, and tells every reader. */
export function saveHideoutManagementLevel(mode: ProfileMode, level: number): void {
  const whole = Number.isFinite(level) ? Math.floor(level) : 0;
  const clamped = Math.min(HIDEOUT_MANAGEMENT_MAX_LEVEL, Math.max(0, whole));
  writeStoredValue(hideoutManagementKey(mode), String(clamped));
}

/** `mode`'s saved level, 0 until one is saved. */
export function useHideoutManagementLevel(mode: ProfileMode): number {
  return parseHideoutManagementLevel(useStoredValue(hideoutManagementKey(mode)));
}
