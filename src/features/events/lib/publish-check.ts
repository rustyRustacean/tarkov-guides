import { blockedFieldMessage, findBlockedPresetText } from "./moderation";
import { parsePreset } from "./preset-schema";

import type { Preset } from "../types";

/**
 * The check every preset passes before it goes public, in one place for
 * both sides: the publish and update routes run it (authoritative), and the
 * publish dialog runs it first, so the owner sees exactly what will be
 * published, or why it can't be, before anything is sent. It pulls in the
 * profanity filter, so the dialog loads this module only when it opens.
 */

/** Why a preset can't be published, with the HTTP status the routes answer with. */
export interface PresetRejection {
  status: 400 | 422;
  error: string;
  reason: string;
  /** For `blocked-text`: which field, and the rule when it's a note. */
  field?: string;
  ruleId?: string;
}

/** Outcome of {@link preparePresetForPublishing}. */
export type PreparedPreset =
  { ok: true; preset: Preset } | { ok: false; rejection: PresetRejection };

/**
 * Validates and cleans a preset someone wants to publish or update: the
 * same `parsePreset` every reader runs, at least one rule, and the
 * profanity filter over every text field. The result carries the public id.
 */
export function preparePresetForPublishing(raw: unknown, id: string): PreparedPreset {
  // The public id replaces the owner's local one before parsing, so a local id
  // `parsePreset` wouldn't accept can't fail the whole preset.
  const preset = parsePreset(typeof raw === "object" && raw !== null ? { ...raw, id } : raw);
  if (!preset) {
    return {
      ok: false,
      rejection: { status: 400, error: "invalid-preset", reason: "The preset needs a name." },
    };
  }
  if (preset.rules.length === 0) {
    return {
      ok: false,
      rejection: {
        status: 400,
        error: "no-rules",
        reason: "Add at least one rule before publishing.",
      },
    };
  }
  // A published preset is its own source: an adopted copy being republished
  // must not point at the preset it came from.
  delete preset.sourcePublicId;
  const blocked = findBlockedPresetText(preset);
  if (blocked) {
    return {
      ok: false,
      rejection: {
        status: 422,
        error: "blocked-text",
        reason: blockedFieldMessage(blocked, preset),
        field: blocked.field,
        ...(blocked.field === "note" ? { ruleId: blocked.ruleId } : {}),
      },
    };
  }
  return { ok: true, preset };
}
