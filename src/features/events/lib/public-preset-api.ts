import {
  forgetPublishedPreset,
  rememberPublishedPreset,
  renamePublishedPreset,
} from "./my-published-presets-storage";
import { isRecord, parsePreset } from "./preset-schema";
import { isManageKey, isPublicPresetId, type PublicPresetSummary } from "./public-presets";

import type { Preset } from "../types";

/**
 * The browser's side of the public preset library: one function per
 * `/api/event-presets` call. Manage keys only ever travel in request
 * bodies, never in a URL, and every preset that comes back is re-validated
 * with `parsePreset`, like anything read from a link or a room. Publishing
 * and unpublishing also update "Your published presets" in this browser.
 */

/** A failed library call: the server's reason (fit to show) and its status (0 when unreachable). */
export class PublicPresetError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PublicPresetError";
  }

  get notFound(): boolean {
    return this.status === 404;
  }
}

/** Whether a published preset is in the library, or hidden after reports until an admin looks. */
export type PublicPresetStatus = "listed" | "hidden";

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function unexpected(): PublicPresetError {
  return new PublicPresetError("The preset library sent something unexpected.", 500);
}

/** A JSON request (method plus body), as the preset routes expect. */
function jsonRequest(method: string, body: unknown): RequestInit {
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

/** Calls a library route, returning its JSON body or throwing a {@link PublicPresetError}. */
async function callLibrary(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new PublicPresetError(
      "Couldn't reach the server. Check your connection and try again.",
      0,
    );
  }
  const body: unknown = await response.json().catch(() => null);
  const record = isRecord(body) ? body : {};
  if (!response.ok) {
    throw new PublicPresetError(
      typeof record.reason === "string" ? record.reason : "Something went wrong. Try again.",
      response.status,
    );
  }
  return record;
}

/** A library list entry, or `null` when it's malformed. */
function parseSummary(value: unknown): PublicPresetSummary | null {
  if (!isRecord(value)) return null;
  const { id, name, uses, rules, publishedAt } = value;
  if (!isPublicPresetId(id) || typeof name !== "string" || !name) return null;
  if (!isCount(uses) || !isCount(rules) || !isCount(publishedAt)) return null;
  return { id, name, uses, rules, publishedAt };
}

function readPreset(body: Record<string, unknown>, id: string): Preset {
  const preset = parsePreset(body.preset);
  if (!preset) throw unexpected();
  return { ...preset, id };
}

/** Every listed preset, most used first (the server ranks them). */
export async function fetchPublicPresets(signal?: AbortSignal): Promise<PublicPresetSummary[]> {
  const body = await callLibrary("/api/event-presets", signal ? { signal } : undefined);
  const list = Array.isArray(body.presets) ? body.presets : [];
  return list.map(parseSummary).filter((entry): entry is PublicPresetSummary => entry !== null);
}

/** One listed preset. Hidden and unpublished ones throw a not-found error. */
export async function fetchPublicPreset(
  id: string,
  signal?: AbortSignal,
): Promise<{ preset: Preset; summary: PublicPresetSummary }> {
  const body = await callLibrary(`/api/event-presets/${id}`, signal ? { signal } : undefined);
  const summary = parseSummary(body.summary);
  if (!summary) throw unexpected();
  return { preset: readPreset(body, id), summary };
}

/** The owner's view of a preset, hidden or not. Needs its manage key. */
export async function fetchOwnedPreset(
  id: string,
  manageKey: string,
  signal?: AbortSignal,
): Promise<{ preset: Preset; summary: PublicPresetSummary; status: PublicPresetStatus }> {
  const body = await callLibrary(`/api/event-presets/${id}`, {
    ...jsonRequest("POST", { manageKey }),
    ...(signal ? { signal } : {}),
  });
  const summary = parseSummary(body.summary);
  if (!summary || (body.status !== "listed" && body.status !== "hidden")) throw unexpected();
  return { preset: readPreset(body, id), summary, status: body.status };
}

/**
 * Publishes `preset` and remembers its manage key in this browser, tied to
 * `sourceId` (the local preset it came from). The key is returned once,
 * here; the server keeps only its hash.
 */
export async function publishPreset(
  preset: Preset,
  sourceId: string,
): Promise<{ id: string; manageKey: string }> {
  const body = await callLibrary("/api/event-presets", jsonRequest("POST", { preset }));
  const { id, manageKey } = body;
  if (!isPublicPresetId(id) || !isManageKey(manageKey)) throw unexpected();
  rememberPublishedPreset({ id, manageKey, name: preset.name, sourceId });
  return { id, manageKey };
}

/** Replaces a published preset's content. Its status doesn't change: a hidden one stays hidden. */
export async function updatePublishedPreset(
  id: string,
  manageKey: string,
  preset: Preset,
): Promise<Preset> {
  const body = await callLibrary(
    `/api/event-presets/${id}`,
    jsonRequest("PUT", { manageKey, preset }),
  );
  const updated = readPreset(body, id);
  renamePublishedPreset(id, updated.name);
  return updated;
}

/** Unpublishes a preset and forgets its manage key. Events that adopted it keep their copies. */
export async function unpublishPreset(id: string, manageKey: string): Promise<void> {
  await callLibrary(`/api/event-presets/${id}`, jsonRequest("DELETE", { manageKey }));
  forgetPublishedPreset(id);
}

/** Reports a preset. The answer is the same whether or not this report changed anything. */
export async function reportPreset(id: string): Promise<void> {
  await callLibrary(`/api/event-presets/${id}/report`, jsonRequest("POST", {}));
}

/**
 * Adopts a listed preset into an event: the server returns a copy (marked
 * with `sourcePublicId`) and counts the use once per event. Needs the
 * event's edit key; the caller adds the copy to the event under a new id.
 */
export async function adoptPublicPreset(
  code: string,
  editKey: string,
  presetId: string,
): Promise<{ preset: Preset; counted: boolean }> {
  const body = await callLibrary(
    `/api/events/${code}/adopt-preset`,
    jsonRequest("POST", { editKey, presetId }),
  );
  const preset = parsePreset(body.preset);
  if (!preset) throw unexpected();
  return { preset, counted: body.counted === true };
}

// Moderation (`/api/event-presets/admin`).
// The admin key goes in the request body only, like every key here.

/** A preset as the moderation page lists it: its list fields and how many distinct people reported it. */
export interface ReviewEntry extends PublicPresetSummary {
  reports: number;
}

/**
 * A moderation entry. A hidden preset with broken metadata comes back with an
 * empty name on purpose, so it can still be reviewed; it gets a placeholder
 * here rather than being dropped like a malformed library entry.
 */
function parseReviewEntry(value: unknown): ReviewEntry | null {
  if (!isRecord(value) || !isCount(value.reports)) return null;
  const named =
    typeof value.name === "string" && value.name ? value : { ...value, name: "(no name)" };
  const summary = parseSummary(named);
  return summary ? { ...summary, reports: value.reports } : null;
}

function callAdmin(adminKey: string, action: string, id?: string) {
  return callLibrary(
    "/api/event-presets/admin",
    jsonRequest("POST", id === undefined ? { adminKey, action } : { adminKey, action, id }),
  );
}

/** The presets hidden from the library (after reports, or by an admin), waiting for review. */
export async function adminListHidden(adminKey: string): Promise<ReviewEntry[]> {
  const body = await callAdmin(adminKey, "list");
  const list = Array.isArray(body.hidden) ? body.hidden : [];
  return list.map(parseReviewEntry).filter((entry): entry is ReviewEntry => entry !== null);
}

/** Any published preset, listed or hidden, for review. Its content is `null` when the room holds nothing usable. */
export async function adminViewPreset(
  adminKey: string,
  id: string,
): Promise<{ entry: ReviewEntry; status: PublicPresetStatus; preset: Preset | null }> {
  const body = await callAdmin(adminKey, "view", id);
  const entry = parseReviewEntry(body);
  if (!entry || (body.status !== "listed" && body.status !== "hidden")) throw unexpected();
  const preset = parsePreset(body.preset);
  return { entry, status: body.status, preset: preset ? { ...preset, id } : null };
}

/** Hides a preset from the library, or lists it again (which also clears its reports). */
export async function adminSetStatus(
  adminKey: string,
  id: string,
  action: "hide" | "restore",
): Promise<void> {
  await callAdmin(adminKey, action, id);
}

/** Deletes a published preset for good. Events that adopted it keep their copies. */
export async function adminDeletePreset(adminKey: string, id: string): Promise<void> {
  await callAdmin(adminKey, "delete", id);
}
