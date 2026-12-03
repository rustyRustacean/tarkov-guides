import { NextResponse } from "next/server";

import { eventRoomIdForCode, isEditKey, isEventCode } from "@/features/events/lib/event-code";
import { isPublicPresetId } from "@/features/events/lib/public-presets";

import {
  failureResponse,
  getPresetRoom,
  notFound,
  presetError,
  presetOk,
  presetRoomId,
  presetStatus,
  readPresetBody,
  readPublishedPreset,
  readSummary,
} from "../../../event-presets/lib/preset-rooms";
import { secretKeyMatches } from "../../../lib/secrets";
import { getLiveblocksServerClient } from "../../../maps-session/lib/liveblocks-server";
import { checkRateLimit, clientIpFrom } from "../../../maps-session/rate-limit";
import { getRoomOfKind } from "../../lib/event-keys";

interface Context {
  params: Promise<{ code: string }>;
}

/** The body is an edit key and a preset id. */
const MAX_BODY_BYTES = 1_000;

/**
 * Adoption flags an event room keeps (`adopted_<presetId>`). Liveblocks
 * allows 50 metadata keys and the event uses 3, and an event holds at most
 * 20 presets at once, so 40 leaves room for presets removed and replaced.
 * Past it, adopting still works but stops counting.
 */
const MAX_ADOPTION_FLAGS = 40;
/** Liveblocks metadata keys must be identifiers, so no colon here. */
const ADOPTION_FLAG_PREFIX = "adopted_";

function adoptionFlag(presetId: string): string {
  return `${ADOPTION_FLAG_PREFIX}${presetId}`;
}

/**
 * Starts an event role preset from the public library: returns a copy of a
 * listed preset, marked with `sourcePublicId`, for the editor to add to the
 * event (the client writes it into the room it's live in, with a fresh id).
 *
 * Also counts the use: the preset's `uses` goes up by one the first time
 * each event adopts it, so its rank reflects events, not clicks. The event
 * room remembers which presets it has adopted as metadata flags (read here
 * anyway, to check the edit key), so adopting, removing and adopting again
 * never counts twice. Needs the event's edit key, so only organizers count.
 *
 * Accepted: the two metadata writes aren't atomic, so two editors of one
 * event adopting the same preset at the same moment, or a retry after the
 * flag write failed, could count twice; two events adopting at once could
 * lose one increment. The count only ranks the list.
 */
export async function POST(request: Request, ctx: Context): Promise<NextResponse> {
  const { code } = await ctx.params;
  if (!checkRateLimit(`event-adopt:${clientIpFrom(request)}`, 20, 60_000)) {
    return presetError(429, "rate-limited", "Too many attempts. Try again shortly.");
  }
  const body = await readPresetBody(request, MAX_BODY_BYTES);
  if (body instanceof NextResponse) return body;
  const { editKey, presetId } = body;
  if (!isEventCode(code) || !isEditKey(editKey) || !isPublicPresetId(presetId)) {
    return presetError(400, "invalid-input", "Missing or malformed fields.");
  }

  try {
    const liveblocks = getLiveblocksServerClient();
    const eventRoomId = eventRoomIdForCode(code);
    // The key first, so a request without one costs a single read.
    const event = await getRoomOfKind(liveblocks, eventRoomId, "event");
    if (!event) return presetError(404, "not-found", "This event doesn't exist or was deleted.");
    if (!secretKeyMatches(editKey, event.metadata.editKeyHash)) {
      return presetError(403, "forbidden", "This edit link isn't valid for this event.");
    }
    // Read straight from Liveblocks, never the CDN, so a just-hidden preset can't be adopted.
    const [presetRoom, preset] = await Promise.all([
      getPresetRoom(liveblocks, presetId),
      readPublishedPreset(liveblocks, presetId),
    ]);
    const summary = presetRoom ? readSummary(presetRoom) : null;
    if (!presetRoom || !summary || !preset || presetStatus(presetRoom.metadata) !== "listed") {
      return notFound();
    }

    const flags = Object.keys(event.metadata).filter((key) => key.startsWith(ADOPTION_FLAG_PREFIX));
    const counted =
      !(adoptionFlag(presetId) in event.metadata) && flags.length < MAX_ADOPTION_FLAGS;
    if (counted) {
      // The count first, then the flag: if the flag write fails, a retry counts
      // again (one extra use) rather than never counting this event at all.
      await liveblocks.updateRoom(presetRoomId(presetId), {
        metadata: { uses: String(summary.uses + 1) },
      });
      await liveblocks.updateRoom(eventRoomId, {
        metadata: { [adoptionFlag(presetId)]: new Date().toISOString() },
      });
    }
    return presetOk({ preset: { ...preset, sourcePublicId: presetId }, counted });
  } catch (error) {
    return failureResponse(error);
  }
}
