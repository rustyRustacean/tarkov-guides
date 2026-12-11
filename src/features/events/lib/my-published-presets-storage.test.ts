import { beforeEach, describe, expect, it } from "vitest";

import {
  eventPresetSourceId,
  forgetPublishedPreset,
  parsePublishedPresets,
  publishedCopyOf,
  rememberPublishedPreset,
  renamePublishedPreset,
} from "./my-published-presets-storage";

const STORAGE_KEY = "tarkovguides.events.published.v1";
const KEY_A = "A".repeat(43);
const KEY_B = "B".repeat(43);

function stored() {
  return parsePublishedPresets(window.localStorage.getItem(STORAGE_KEY) ?? "");
}

describe("my-published-presets-storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    forgetPublishedPreset("abcdefghjk");
    forgetPublishedPreset("bcdefghjkm");
  });

  it("remembers presets newest first, keeping a known name and source when given none", () => {
    rememberPublishedPreset(
      { id: "abcdefghjk", manageKey: KEY_A, name: "Bolt only", sourceId: "local-1" },
      1,
    );
    rememberPublishedPreset({ id: "bcdefghjkm", manageKey: KEY_B, name: "DMR only" }, 2);
    rememberPublishedPreset({ id: "abcdefghjk", manageKey: KEY_A, name: "" }, 3);
    expect(stored().map((entry) => [entry.id, entry.name, entry.sourceId])).toEqual([
      ["abcdefghjk", "Bolt only", "local-1"],
      ["bcdefghjkm", "DMR only", undefined],
    ]);
  });

  it("finds the published copy of a local preset by its source id", () => {
    rememberPublishedPreset(
      { id: "abcdefghjk", manageKey: KEY_A, name: "Bolt only", sourceId: "local-1" },
      1,
    );
    expect(publishedCopyOf(stored(), "local-1")?.id).toBe("abcdefghjk");
    expect(publishedCopyOf(stored(), "local-2")).toBeUndefined();
    // An event's role preset is scoped by its event code.
    rememberPublishedPreset(
      {
        id: "bcdefghjkm",
        manageKey: KEY_B,
        name: "DMR",
        sourceId: eventPresetSourceId("cdefghjkmn", "r1"),
      },
      2,
    );
    expect(publishedCopyOf(stored(), eventPresetSourceId("cdefghjkmn", "r1"))?.id).toBe(
      "bcdefghjkm",
    );
    expect(publishedCopyOf(stored(), eventPresetSourceId("defghjkmnp", "r1"))).toBeUndefined();
  });

  it("renames, and forgets a preset along with its manage key", () => {
    rememberPublishedPreset({ id: "abcdefghjk", manageKey: KEY_A, name: "Old" }, 1);
    renamePublishedPreset("abcdefghjk", "New");
    expect(stored()[0]?.name).toBe("New");
    forgetPublishedPreset("abcdefghjk");
    expect(stored()).toEqual([]);
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toContain(KEY_A);
  });

  it("keeps up to 200 manage keys, so a busy organizer doesn't lose one at 51", () => {
    // Ten-character ids from the public alphabet: "ab" plus a padded base-8 counter written in a..h.
    const idFor = (i: number) => {
      const digits = i.toString(8).padStart(8, "0");
      return `ab${digits.replace(/[0-7]/g, (digit) => "abcdefgh".charAt(Number(digit)))}`;
    };
    const ids = Array.from({ length: 201 }, (_, i) => idFor(i));
    ids.forEach((id, i) => {
      rememberPublishedPreset({ id, manageKey: KEY_A, name: `Preset ${String(i)}` }, i + 1);
    });
    const all = stored();
    expect(all).toHaveLength(200);
    // Only the oldest one is gone.
    expect(all.some((entry) => entry.id === ids[0])).toBe(false);
    expect(all.some((entry) => entry.id === ids[1])).toBe(true);
  });

  it("drops malformed entries and duplicate ids", () => {
    expect(
      parsePublishedPresets(
        JSON.stringify([
          { id: "abcdefghjk", manageKey: KEY_A, name: "ok", savedAt: 2, sourceId: "bad id!" },
          { id: "abcdefghjk", manageKey: KEY_B, name: "duplicate", savedAt: 1 },
          { id: "bad", manageKey: KEY_A },
          { id: "bcdefghjkm", manageKey: "short" },
          "junk",
        ]),
      ),
    ).toEqual([{ id: "abcdefghjk", manageKey: KEY_A, name: "ok", savedAt: 2 }]);
    expect(parsePublishedPresets("{not json")).toEqual([]);
  });
});
