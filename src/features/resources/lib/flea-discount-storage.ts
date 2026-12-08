import { HIDEOUT_MANAGEMENT_MAX_LEVEL } from "@/shared/lib/flea-market/flea-tax";

import {
  removeStoredValuesWithPrefix,
  useStoredValue,
  writeStoredValue,
} from "./local-storage-value";

import type { ProfileMode } from "@/features/progress-tracker/types";

/**
 * The reader's Hideout Management skill level for the Flea Fee Calculator,
 * saved in this browser, one per Progress Tracker profile and game mode:
 * each profile usually stands for a different Tarkov account, and each mode
 * is its own character. With no active profile there's one level per mode,
 * and a profile that hasn't saved its own level uses that one, so a level
 * set before making a profile isn't lost. The site doesn't track skills
 * anywhere else, so this is the only copy; it isn't part of a profile's
 * backup, and deleting a profile or clearing all progress removes it.
 */

const KEY_PREFIX = "tarkovguides.flea-fee-hideout-management";

/** The storage key for a character's level: `profileId` is the active profile, or `null` with none. */
export function hideoutManagementKey(profileId: string | null, mode: ProfileMode): string {
  return profileId === null ? `${KEY_PREFIX}.${mode}` : `${KEY_PREFIX}.${profileId}.${mode}`;
}

/** Removes `profileId`'s saved levels in every mode, or every saved level when `profileId` is omitted. */
export function clearHideoutManagementLevels(profileId?: string): void {
  removeStoredValuesWithPrefix(
    profileId === undefined ? `${KEY_PREFIX}.` : `${KEY_PREFIX}.${profileId}.`,
  );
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

/** A character's saved level, else the no-profile level for `mode`, else 0. */
export function useHideoutManagementLevel(profileId: string | null, mode: ProfileMode): number {
  const own = useStoredValue(hideoutManagementKey(profileId, mode));
  const withoutProfile = useStoredValue(hideoutManagementKey(null, mode));
  return parseHideoutManagementLevel(own === "" ? withoutProfile : own);
}
