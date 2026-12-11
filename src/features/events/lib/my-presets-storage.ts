import { useMemo } from "react";

import { createLocalStorageStore } from "./local-storage-store";
import { parsePreset } from "./preset-schema";

import type { Preset } from "../types";

/**
 * "My presets": presets kept in this browser for reuse across events. Only
 * ever local; nothing here goes public unless the user publishes it
 * themselves (the Publish button, which opens `PublishPresetDialog`).
 * Stored through `createLocalStorageStore` (in-memory fallback, cross-tab
 * sync) and validated on read.
 */

/** The page path for editing one of My presets, or a new one. */
export function myPresetEditPath(id?: string): string {
  return `/resources/events/my-presets/edit${id ? `?id=${encodeURIComponent(id)}` : ""}`;
}

/** The most presets kept. */
export const MAX_MY_PRESETS = 50;

const store = createLocalStorageStore("tarkovguides.events.presets.v1");

/** Parses the stored list, dropping malformed presets and duplicate ids. */
export function parseMyPresets(raw: string): Preset[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: Preset[] = [];
    for (const value of parsed) {
      const preset = parsePreset(value);
      if (!preset || seen.has(preset.id)) continue;
      seen.add(preset.id);
      out.push(preset);
    }
    return out.slice(0, MAX_MY_PRESETS);
  } catch {
    return [];
  }
}

/** Adds a preset, or replaces the one with the same id (keeping its place in the list). */
export function saveMyPreset(preset: Preset): void {
  const presets = parseMyPresets(store.read());
  const at = presets.findIndex((existing) => existing.id === preset.id);
  if (at === -1) presets.unshift(preset);
  else presets[at] = preset;
  store.write(JSON.stringify(presets.slice(0, MAX_MY_PRESETS)));
}

/** Removes a preset from this browser. */
export function deleteMyPreset(id: string): void {
  store.write(JSON.stringify(parseMyPresets(store.read()).filter((preset) => preset.id !== id)));
}

/** The presets kept in this browser. */
export function useMyPresets(): readonly Preset[] {
  const raw = store.useValue();
  return useMemo(() => parseMyPresets(raw), [raw]);
}
