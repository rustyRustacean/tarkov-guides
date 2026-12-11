"use client";

import { useProgressTrackerStore } from "../store";

import { clearProfileStorage } from "./profile-storage";

import type { ProgressTrackerSnapshot } from "./types";

/**
 * Replaces every profile with `snapshot`'s (a restored backup or a linked
 * folder's copy), then removes the per-character browser data of every
 * profile the snapshot doesn't have, since those profiles are gone from
 * this browser. Not for the first load on mount (the store starts empty,
 * so there's nothing to drop) or for the end of device-sync viewing (that
 * only ever swapped the active progress bucket, never the profile list).
 */
export function restoreSnapshot(snapshot: ProgressTrackerSnapshot): void {
  const kept = new Set(snapshot.profiles.map((profile) => profile.id));
  const store = useProgressTrackerStore.getState();
  const dropped = store.profiles.map((profile) => profile.id).filter((id) => !kept.has(id));
  store.hydrate(snapshot);
  for (const id of dropped) clearProfileStorage(id);
}
