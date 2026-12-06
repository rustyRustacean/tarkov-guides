import { LiveblocksError } from "@liveblocks/node";

type Metadata = Record<string, string | string[]>;

/**
 * Room metadata rules the real Liveblocks API enforces, for test fakes of
 * `createRoom` and `updateRoom`. A fake that accepts anything let an
 * `adopted:<id>` key pass every test while the real API refused it.
 *
 * From Liveblocks' docs: at most 50 keys, keys at most 40 characters,
 * values (a string or a list of strings) at most 256 characters, and `null`
 * in an update deletes the key. The identifier rule comes from the API's
 * own 422 ("Must be valid identifier"). Where the docs don't say how
 * something counts, this errs strict: values count UTF-8 bytes, and each
 * list item is held to the value limit.
 */
const MAX_KEYS = 50;
const MAX_KEY_LENGTH = 40;
const MAX_VALUE_LENGTH = 256;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

async function refuse(reason: string): Promise<never> {
  throw await LiveblocksError.from(new Response(reason, { status: 422 }));
}

function valueFits(value: string): boolean {
  return new TextEncoder().encode(value).length <= MAX_VALUE_LENGTH;
}

/**
 * Applies an update to a fake room's metadata as Liveblocks would, or
 * rejects with the 422 Liveblocks would send (leaving the room unchanged).
 * For `createRoom`, pass `{}` as the room.
 */
export async function mergeRoomMetadata(
  room: Metadata,
  update: Record<string, string | string[] | null>,
): Promise<void> {
  const keys = new Set(Object.keys(room));
  for (const [key, value] of Object.entries(update)) {
    if (!IDENTIFIER.test(key)) return refuse(`Invalid key '${key}': Must be valid identifier`);
    if (key.length > MAX_KEY_LENGTH) return refuse(`Key '${key}' is too long`);
    if (value === null) {
      keys.delete(key);
      continue;
    }
    const items = typeof value === "string" ? [value] : value;
    if (!items.every(valueFits)) return refuse(`Value for '${key}' is too long`);
    keys.add(key);
  }
  if (keys.size > MAX_KEYS) return refuse("Too many metadata entries");
  // Checked in full first, so a refused update changes nothing.
  for (const [key, value] of Object.entries(update)) {
    if (value === null) Reflect.deleteProperty(room, key);
    else room[key] = value;
  }
}
