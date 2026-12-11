import { profileStorageKey } from "@/features/progress-tracker/persistence/profile-storage";
import { HIDEOUT_MANAGEMENT_MAX_LEVEL } from "@/shared/lib/flea-market/flea-tax";
import { useStoredValue, writeStoredValue } from "@/shared/lib/persistence/local-storage-value";

import type { ProfileMode } from "@/features/progress-tracker/types";

/**
 * The reader's Hideout Management skill level for the Flea Fee Calculator,
 * saved in this browser, one per Progress Tracker profile and game mode:
 * each profile usually stands for a different Tarkov account, and each mode
 * is its own character. A profile's level is per-character data under the
 * tracker's `profileStorageKey`, so deleting the profile, wiping that
 * character, or clearing all progress removes it. With no active profile
 * there's one level per mode of its own. A profile never borrows that one:
 * a new profile is usually a different account, and a wiped character
 * should start again at 0. The site doesn't track skills anywhere else, so
 * this is the only copy; it isn't part of a profile's backup.
 */

const NAME = "flea-fee-hideout-management";

/** The storage key for a character's level: `profileId` is the active profile, or `null` with none. */
export function hideoutManagementKey(profileId: string | null, mode: ProfileMode): string {
  return profileId === null
    ? `tarkovguides.${NAME}.${mode}`
    : profileStorageKey(profileId, mode, NAME);
}

/** A stored level as a whole number from 0 to the max; anything unreadable counts as 0. */
export function parseHideoutManagementLevel(raw: string): number {
  if (!/^\d+$/.test(raw)) return 0;
  return Math.min(HIDEOUT_MANAGEMENT_MAX_LEVEL, Number(raw));
}

/** Saves a character's level, clamped to 0 to the max, and tells every reader. */
export function saveHideoutManagementLevel(
  profileId: string | null,
  mode: ProfileMode,
  level: number,
): void {
  const whole = Number.isFinite(level) ? Math.floor(level) : 0;
  const clamped = Math.min(HIDEOUT_MANAGEMENT_MAX_LEVEL, Math.max(0, whole));
  writeStoredValue(hideoutManagementKey(profileId, mode), String(clamped));
}

/** A character's saved level, 0 until one is saved. */
export function useHideoutManagementLevel(profileId: string | null, mode: ProfileMode): number {
  return parseHideoutManagementLevel(useStoredValue(hideoutManagementKey(profileId, mode)));
}
