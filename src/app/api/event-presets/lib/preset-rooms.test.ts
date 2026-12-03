import { describe, expect, it } from "vitest";

import { presetStatus, readSummary, reporterHashes } from "./preset-rooms";

import type { RoomData } from "@liveblocks/node";

const ID = "abcdefghjk";

function room(metadata: Record<string, string | string[]>, id = `preset:${ID}`): RoomData {
  return {
    type: "room",
    id,
    createdAt: new Date(0),
    organizationId: "org",
    defaultAccesses: [],
    usersAccesses: {},
    groupsAccesses: {},
    metadata,
  };
}

const LISTED = {
  kind: "preset",
  status: "listed",
  name: "Bolt-action specialist",
  uses: "4",
  rules: "3",
  publishedAt: "2026-11-27T12:00:00.000Z",
};

describe("readSummary", () => {
  it("reads a listed preset's metadata", () => {
    expect(readSummary(room(LISTED))).toEqual({
      id: ID,
      name: "Bolt-action specialist",
      uses: 4,
      rules: 3,
      publishedAt: Date.parse("2026-11-27T12:00:00.000Z"),
    });
  });

  it("reads only well-formed metadata", () => {
    expect(readSummary(room(LISTED, "events:abcdefghjk"))).toBeNull();
    expect(readSummary(room(LISTED, "preset:NOPE"))).toBeNull();
    expect(readSummary(room({ ...LISTED, kind: "event" }))).toBeNull();
    expect(readSummary(room({ ...LISTED, name: "" }))).toBeNull();
    expect(readSummary(room({ ...LISTED, name: ["a", "b"] }))).toBeNull();
  });

  it("treats a malformed count or date as zero", () => {
    const summary = readSummary(
      room({ ...LISTED, uses: "-3", rules: "lots", publishedAt: "yesterday" }),
    );
    expect(summary).toMatchObject({ uses: 0, rules: 0, publishedAt: 0 });
  });
});

describe("presetStatus", () => {
  it("is listed or hidden, and null for anything that isn't a preset room", () => {
    expect(presetStatus(LISTED)).toBe("listed");
    expect(presetStatus({ ...LISTED, status: "hidden" })).toBe("hidden");
    expect(presetStatus({ ...LISTED, status: "deleted" })).toBeNull();
    expect(presetStatus({ ...LISTED, kind: "event" })).toBeNull();
  });
});

describe("reporterHashes", () => {
  it("keeps distinct, well-formed hashes, at most three", () => {
    const [a, b, c, d] = ["a".repeat(64), "b".repeat(64), "c".repeat(64), "d".repeat(64)];
    expect(reporterHashes({ reporters: [a, a, b, "1.2.3.4", c, d] })).toEqual([a, b, c]);
    expect(reporterHashes({ reporters: "a".repeat(64) })).toEqual([]);
    expect(reporterHashes({})).toEqual([]);
  });
});
