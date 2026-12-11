import { useMemo } from "react";

import { cleanText } from "./clean-text";
import { createLocalStorageStore } from "./local-storage-store";
import { PRESET_LIMITS } from "./preset-schema";
import { isManageKey, isPublicPresetId } from "./public-presets";

/**
 * "Your published presets": the public presets this browser can manage, in
 * `localStorage`. Each entry holds the preset's manage key, which, like an
 * event's edit key, is a capability: anyone who reads it can edit or
 * unpublish that preset. It's kept because losing it would lock the owner
 * out, and "Forget" removes it.
 *
 * `sourceId` is the local preset it was published from (a My presets id, or
 * `event:<code>:<id>` for an event's role preset, since an imported copy of
 * an event keeps its preset ids), so publishing that preset again offers to
 * update the copy already in the library instead of adding a second one.
 */

const STORAGE_KEY = "tarkovguides.events.published.v1";

/**
 * The most entries remembered; the oldest drop off first. A dropped entry
 * takes its manage key with it, so this is far past normal use (publishing
 * is limited to 5 an hour), and 200 entries are still only about 30 KB.
 */
const MAX_REMEMBERED = 200;

/** A My presets id, or an {@link eventPresetSourceId}. Room for a 10-character code and a 40-character id. */
const SOURCE_ID_PATTERN = /^[A-Za-z0-9_:-]{1,64}$/;

/** The `sourceId` of an event's role preset: scoped by the event, since an imported copy of an event keeps its preset ids. */
export function eventPresetSourceId(code: string, presetId: string): string {
  return `event:${code}:${presetId}`;
}

/** A public preset this browser can manage. */
export interface PublishedPreset {
  id: string;
  manageKey: string;
  /** The preset's name when last seen, for the list. */
  name: string;
  /** The local preset it was published from, when known. */
  sourceId?: string;
  savedAt: number;
}

const store = createLocalStorageStore(STORAGE_KEY);

/** Parses the stored list, dropping anything malformed and repeated ids. Newest first. */
export function parsePublishedPresets(raw: string): PublishedPreset[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: PublishedPreset[] = [];
    for (const value of parsed) {
      if (typeof value !== "object" || value === null) continue;
      const { id, manageKey, name, sourceId, savedAt } = value as Record<string, unknown>;
      if (!isPublicPresetId(id) || !isManageKey(manageKey) || seen.has(id)) continue;
      seen.add(id);
      const entry: PublishedPreset = {
        id,
        manageKey,
        name: cleanText(name, PRESET_LIMITS.name) || "Untitled preset",
        savedAt: typeof savedAt === "number" && Number.isFinite(savedAt) ? savedAt : 0,
      };
      if (typeof sourceId === "string" && SOURCE_ID_PATTERN.test(sourceId)) {
        entry.sourceId = sourceId;
      }
      out.push(entry);
    }
    return out.sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_REMEMBERED);
  } catch {
    return [];
  }
}

function readAll(): PublishedPreset[] {
  return parsePublishedPresets(store.read());
}

/**
 * Adds or refreshes a published preset, moving it to the top. An empty
 * `name` or a missing `sourceId` keeps what's already remembered (opening a
 * manage link knows the key before it knows the preset).
 */
export function rememberPublishedPreset(
  entry: Omit<PublishedPreset, "savedAt">,
  now = Date.now(),
): void {
  const all = readAll();
  const known = all.find((existing) => existing.id === entry.id);
  const next: PublishedPreset = {
    id: entry.id,
    manageKey: entry.manageKey,
    name: entry.name || (known?.name ?? "Untitled preset"),
    savedAt: now,
  };
  const sourceId = entry.sourceId ?? known?.sourceId;
  if (sourceId) next.sourceId = sourceId;
  const others = all.filter((existing) => existing.id !== entry.id);
  store.write(JSON.stringify([next, ...others].slice(0, MAX_REMEMBERED)));
}

/** Updates the remembered name of a published preset, if it's in the list. */
export function renamePublishedPreset(id: string, name: string): void {
  const all = readAll();
  const target = all.find((entry) => entry.id === id);
  if (!target || !name || target.name === name) return;
  store.write(JSON.stringify(all.map((entry) => (entry.id === id ? { ...entry, name } : entry))));
}

/** Removes a published preset (and its manage key) from this browser. The preset stays published. */
export function forgetPublishedPreset(id: string): void {
  store.write(JSON.stringify(readAll().filter((entry) => entry.id !== id)));
}

/** The manage key stored for public preset `id`, or `null`. Outside React; components use {@link usePublishedPresetKey}. */
export function publishedPresetKey(id: string): string | null {
  return readAll().find((entry) => entry.id === id)?.manageKey ?? null;
}

/** The entry published from local preset `sourceId`, if this browser published one. */
export function publishedCopyOf(
  entries: readonly PublishedPreset[],
  sourceId: string,
): PublishedPreset | undefined {
  return entries.find((entry) => entry.sourceId === sourceId);
}

/** The public presets this browser can manage, newest first. */
export function usePublishedPresets(): readonly PublishedPreset[] {
  const raw = store.useValue();
  return useMemo(() => parsePublishedPresets(raw), [raw]);
}

/** The manage key this browser holds for public preset `id`, or `null`. */
export function usePublishedPresetKey(id: string): string | null {
  return usePublishedPresets().find((entry) => entry.id === id)?.manageKey ?? null;
}
