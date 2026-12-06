import { LiveblocksError } from "@liveblocks/node";
import { describe, expect, it } from "vitest";

import { mergeRoomMetadata } from "./liveblocks-metadata";

async function refusal(update: Parameters<typeof mergeRoomMetadata>[1], current = {}) {
  const error: unknown = await mergeRoomMetadata(current, update).catch((e: unknown) => e);
  return error instanceof LiveblocksError ? error.status : null;
}

describe("mergeRoomMetadata, the test fakes' copy of Liveblocks' metadata rules", () => {
  it("merges an update into the room's metadata, and null deletes a key", async () => {
    const room = { kind: "preset", reporters: ["a"] };
    await mergeRoomMetadata(room, { uses: "1", reporters: null });
    expect(room).toEqual({ kind: "preset", uses: "1" });
  });

  it("refuses keys that aren't identifiers, or longer than 40 characters", async () => {
    expect(await refusal({ "adopted:abc": "x" })).toBe(422);
    expect(await refusal({ "1st": "x" })).toBe(422);
    expect(await refusal({ ["k".repeat(41)]: "x" })).toBe(422);
    expect(await refusal({ ["k".repeat(40)]: "x" })).toBeNull();
  });

  it("refuses values past 256 characters, counted as UTF-8 bytes to be safe", async () => {
    expect(await refusal({ name: "n".repeat(257) })).toBe(422);
    // 129 two byte characters: 258 bytes.
    expect(await refusal({ name: String.fromCharCode(0xe9).repeat(129) })).toBe(422);
    expect(await refusal({ reporters: ["r".repeat(257)] })).toBe(422);
    expect(await refusal({ name: "n".repeat(256) })).toBeNull();
  });

  it("refuses an update that would leave more than 50 keys, and changes nothing", async () => {
    const room = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${String(i)}`, "x"]));
    expect(await refusal({ extra: "x" }, room)).toBe(422);
    expect(room).not.toHaveProperty("extra");
    expect(await refusal({ k0: null, extra: "x" }, room)).toBeNull();
  });
});
