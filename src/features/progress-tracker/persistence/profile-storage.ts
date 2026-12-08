import { removeStoredValuesWithPrefix } from "@/shared/lib/persistence/local-storage-value";

import type { ProfileMode } from "../types";

/**
 * Browser data that belongs to one character (a profile in one mode) but
 * lives outside the tracker store, such as the Flea Fee Calculator's
 * Hideout Management level. Every such key sits under one prefix that the
 * Progress Tracker owns, so the tracker can remove a character's data
 * without knowing which features saved it: deleting a profile, wiping a
 * character, replacing the profiles from a backup or a linked folder
 * (`restore-snapshot.ts`), and clearing all progress all go through
 * {@link clearProfileStorage}.
 *
 * Read and write these keys through `local-storage-value.ts`, so clearing
 * them updates readers in this tab too.
 */
const PROFILE_STORAGE_PREFIX = "tarkovguides.profile";

/**
 * A profile id made safe to sit between dots. Ids are UUIDs, but an
 * imported file can carry any string, and an id with a dot in it would
 * otherwise make one profile's prefix match another's keys.
 */
function idSegment(profileId: string): string {
  return encodeURIComponent(profileId).replace(/\./g, "%2E");
}

/** The key for one character's `name` value, e.g. `"flea-fee-hideout-management"`. */
export function profileStorageKey(profileId: string, mode: ProfileMode, name: string): string {
  return `${PROFILE_STORAGE_PREFIX}.${idSegment(profileId)}.${mode}.${name}`;
}

/**
 * Removes per-character browser data: one character's (`profileId` and
 * `mode`), one profile's in every mode (`profileId` only), or every
 * profile's (no arguments).
 */
export function clearProfileStorage(profileId?: string, mode?: ProfileMode): void {
  if (profileId === undefined) {
    removeStoredValuesWithPrefix(`${PROFILE_STORAGE_PREFIX}.`);
  } else if (mode === undefined) {
    removeStoredValuesWithPrefix(`${PROFILE_STORAGE_PREFIX}.${idSegment(profileId)}.`);
  } else {
    removeStoredValuesWithPrefix(`${PROFILE_STORAGE_PREFIX}.${idSegment(profileId)}.${mode}.`);
  }
}
