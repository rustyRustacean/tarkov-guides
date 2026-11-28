import { useSyncExternalStore } from "react";

/**
 * One `localStorage` key, read through `useSyncExternalStore`: an in-memory
 * copy covers the visit when storage is blocked, and other tabs' writes
 * arrive through the `storage` event. The storage pattern behind "Your
 * events", "My presets" and "Your published presets"; callers parse and validate the raw
 * string themselves, since anything stored may have been tampered with.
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
    memory = value;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Storage blocked: the in-memory copy covers this visit.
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
