import { useMemo } from "react";

import { isEditKey, isEventCode } from "./event-code";
import { cleanText, EVENT_LIMITS } from "./event-schema";
import { createLocalStorageStore } from "./local-storage-store";

/**
 * What this browser remembers about events, in `localStorage`: the events
 * it can edit (code plus edit key, so the organizer can come back without
 * digging up the link), the scorer's display name, and a participant id.
 *
 * An edit key is a capability, like a map session's host id: anyone who
 * reads it can edit that event. It's kept here because losing it would lock
 * the organizer out of their own event, and "Forget" removes it. Each key
 * is a `createLocalStorageStore`, so it still works for the visit when
 * storage is blocked.
 */

const myEvents = createLocalStorageStore("tarkovguides.events.mine.v1");
const scorerName = createLocalStorageStore("tarkovguides.events.scorer-name");
const participantId = createLocalStorageStore("tarkovguides.events.participant-id");

/** The most events remembered; the oldest drop off first. */
const MAX_REMEMBERED = 50;

/** An event this browser can edit. */
export interface RememberedEvent {
  code: string;
  editKey: string;
  /** The event's name when last seen, for the list. */
  name: string;
  savedAt: number;
}

/** Parses the stored list, dropping anything malformed. Newest first. */
export function parseRememberedEvents(raw: string): RememberedEvent[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const events: RememberedEvent[] = [];
    for (const value of parsed) {
      if (typeof value !== "object" || value === null) continue;
      const { code, editKey, name, savedAt } = value as Record<string, unknown>;
      if (!isEventCode(code) || !isEditKey(editKey) || seen.has(code)) continue;
      seen.add(code);
      events.push({
        code,
        editKey,
        name: cleanText(name, EVENT_LIMITS.eventName) || "Untitled event",
        savedAt: typeof savedAt === "number" && Number.isFinite(savedAt) ? savedAt : 0,
      });
    }
    return events.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

function readRemembered(): RememberedEvent[] {
  return parseRememberedEvents(myEvents.read());
}

/**
 * Adds or refreshes an event in the list, moving it to the top. An empty
 * `name` keeps the name already remembered for that code (opening an edit
 * link knows the key before it knows the event's name).
 */
export function rememberEvent(event: Omit<RememberedEvent, "savedAt">, now = Date.now()): void {
  const events = readRemembered();
  const known = events.find((existing) => existing.code === event.code);
  const name = event.name !== "" ? event.name : (known?.name ?? "Untitled event");
  const others = events.filter((existing) => existing.code !== event.code);
  const next = [{ ...event, name, savedAt: now }, ...others].slice(0, MAX_REMEMBERED);
  myEvents.write(JSON.stringify(next));
}

/** Updates the remembered name of an event, if it's in the list. */
export function renameRememberedEvent(code: string, name: string): void {
  const events = readRemembered();
  const target = events.find((event) => event.code === code);
  if (!target || target.name === name) return;
  myEvents.write(
    JSON.stringify(events.map((event) => (event.code === code ? { ...event, name } : event))),
  );
}

/** Removes an event (and its edit key) from this browser. The event itself is untouched. */
export function forgetEvent(code: string): void {
  myEvents.write(JSON.stringify(readRemembered().filter((event) => event.code !== code)));
}

/** The events this browser can edit, newest first. */
export function useRememberedEvents(): readonly RememberedEvent[] {
  const raw = myEvents.useValue();
  return useMemo(() => parseRememberedEvents(raw), [raw]);
}

/** The edit key this browser holds for `code`, or `null`. */
export function useRememberedEditKey(code: string): string | null {
  const events = useRememberedEvents();
  return events.find((event) => event.code === code)?.editKey ?? null;
}

/** The scorer's display name ("" until they set one). */
export function useScorerName(): string {
  return cleanText(scorerName.useValue(), EVENT_LIMITS.scorerName);
}

/** Saves the scorer's display name. */
export function saveScorerName(name: string): void {
  scorerName.write(cleanText(name, EVENT_LIMITS.scorerName));
}

/** A stable random id for this browser, sent when connecting to an event room (Liveblocks counts users by it). */
export function getEventParticipantId(): string {
  const existing = participantId.read();
  if (/^[A-Za-z0-9-]{8,64}$/.test(existing)) return existing;
  const id = crypto.randomUUID();
  participantId.write(id);
  return id;
}
