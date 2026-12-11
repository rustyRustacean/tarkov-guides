import { useSyncExternalStore } from "react";

/**
 * One `localStorage` key, read through `useSyncExternalStore`: an in-memory
 * copy covers the visit when storage refuses a write, and other tabs' writes
 * arrive through the `storage` event. The storage pattern behind "Your
 * events", "My presets" and "Your published presets"; callers parse and validate the raw
 * string themselves, since anything stored may have been tampered with.
 *
 * Reads go to storage whenever it works, never to a copy: a tab with nothing
 * subscribed hears no `storage` events, so a copy kept after its own write
 * would go stale, and its next read-modify-write would erase what other
 * tabs saved (a manage key, for one).
 */
export interface LocalStorageStore {
  /** The stored string, or "" when there's none. */
  read: () => string;
  write: (value: string) => void;
  /** The stored string, re-rendering on every change ("" while rendering on the server). */
  useValue: () => string;
}

/** A {@link LocalStorageStore} for `key`. Create one per key, at module level. */
export function createLocalStorageStore(key: string): LocalStorageStore {
  const listeners = new Set<() => void>();
  // Set only while storage refuses writes; cleared by the next write that lands.
  let memory: string | null = null;

  const read = (): string => {
    if (memory !== null) return memory;
    try {
      return window.localStorage.getItem(key) ?? "";
    } catch {
      return "";
    }
  };

  const write = (value: string): void => {
    try {
      window.localStorage.setItem(key, value);
      memory = null;
    } catch {
      // Storage blocked or full: the in-memory copy covers this visit.
      memory = value;
    }
    for (const listener of listeners) listener();
  };

  const subscribe = (onChange: () => void): (() => void) => {
    listeners.add(onChange);
    const onStorage = (event: StorageEvent) => {
      // `key` is null when another tab cleared all storage.
      if (event.key !== key && event.key !== null) return;
      memory = null;
      onChange();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("storage", onStorage);
    };
  };

  return {
    read,
    write,
    useValue: () => useSyncExternalStore(subscribe, read, () => ""),
  };
}
