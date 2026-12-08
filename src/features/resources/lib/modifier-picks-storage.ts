import { useMemo } from "react";

import { useStoredValue, writeStoredValue } from "@/shared/lib/persistence/local-storage-value";

/**
 * The reader's modifier picks, kept in `localStorage` as a JSON id list so
 * a plan survives a reload. Storage access (blocked storage, other tabs,
 * server render) is handled by `shared/lib/persistence/local-storage-value.ts`.
 */

/** Parses stored picks, keeping only ids in `validIds`, in their stored order. */
export function parsePicks(raw: string, validIds: ReadonlySet<string>): readonly string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed)].filter(
      (id): id is string => typeof id === "string" && validIds.has(id),
    );
  } catch {
    return [];
  }
}

/** Saves the picks under `key` and tells every reader. */
export function savePicks(key: string, ids: readonly string[]): void {
  writeStoredValue(key, JSON.stringify(ids));
}

/** The saved picks under `key`, filtered to `validIds`. */
export function usePicks(key: string, validIds: ReadonlySet<string>): readonly string[] {
  const raw = useStoredValue(key);
  return useMemo(() => parsePicks(raw, validIds), [raw, validIds]);
}
