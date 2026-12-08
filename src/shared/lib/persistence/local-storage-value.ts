import { useSyncExternalStore } from "react";

/**
 * A string kept in `localStorage` for one key: small reader choices such as
 * the Seasonal Modifier Planner's picks and the Flea Fee Calculator's
 * Hideout Management level, and the Progress Tracker's per-profile keys
 * (`features/progress-tracker/persistence/profile-storage.ts`). Read through
 * `useSyncExternalStore`, so storage is the source of truth, not React
 * state, with an in-memory copy so saving still works this visit when
 * storage is blocked (private windows, disabled site data). The server
 * snapshot is `""`, so the first render matches the server's.
 */
const listeners = new Set<() => void>();
const memory = new Map<string, string>();

/** The stored string under `key`, or `""` when nothing is saved or storage is blocked. */
export function readStoredValue(key: string): string {
  const cached = memory.get(key);
  if (cached !== undefined) return cached;
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  // Another tab saved: drop this tab's cached copy so the new value is read.
  // A `null` key means that tab cleared all of storage.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null) memory.clear();
    else memory.delete(event.key);
    onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Saves `raw` under `key` and tells every reader. */
export function writeStoredValue(key: string, raw: string): void {
  memory.set(key, raw);
  try {
    window.localStorage.setItem(key, raw);
  } catch {
    // Storage blocked: the in-memory copy keeps the tool working this visit.
  }
  for (const listener of listeners) listener();
}

/** Removes every stored value whose key starts with `prefix`, and tells every reader. */
export function removeStoredValuesWithPrefix(prefix: string): void {
  for (const key of [...memory.keys()]) {
    if (key.startsWith(prefix)) memory.delete(key);
  }
  try {
    const storage = window.localStorage;
    const matching: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(prefix)) matching.push(key);
    }
    for (const key of matching) storage.removeItem(key);
  } catch {
    // Storage blocked: only the in-memory copies existed.
  }
  for (const listener of listeners) listener();
}

/** The stored string under `key`, re-rendering when any tab saves a new one. */
export function useStoredValue(key: string): string {
  return useSyncExternalStore(
    subscribe,
    () => readStoredValue(key),
    () => "",
  );
}
