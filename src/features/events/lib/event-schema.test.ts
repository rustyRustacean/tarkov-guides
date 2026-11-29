import { describe, expect, it } from "vitest";

import { defaultSettings, emptyEventDocument } from "./defaults";
import { cleanText, parseEventDocument, parseSettings } from "./event-schema";

/** Zero-width space and right-to-left override, written as codes because they are invisible. */
const ZWSP = String.fromCharCode(0x200b);
const RLO = String.fromCharCode(0x202e);
const SOFT_HYPHEN = String.fromCharCode(0xad);
const LRI = String.fromCharCode(0x2066);
const PDI = String.fromCharCode(0x2069);
const LF = String.fromCharCode(10);
const TAB = String.fromCharCode(9);

describe("cleanText", () => {
  it("strips control, zero-width and bidi characters, trims and caps length", () => {
    expect(cleanText(`  Te${ZWSP}am${RLO}\u0007 `, 40)).toBe("Team");
    expect(cleanText("abcdef", 3)).toBe("abc");
    expect(cleanText(42, 10)).toBe("");
  });

  it("strips soft hyphens and bidi isolates", () => {
    expect(cleanText(`Sca${SOFT_HYPHEN}v ${LRI}Team${PDI}`, 40)).toBe("Scav Team");
  });

  it("turns line breaks and tabs into spaces, so words stay apart", () => {
    expect(cleanText(`No stims${LF}Hit and run${TAB}only`, 80)).toBe("No stims Hit and run only");
  });

  describe("subdivision flags", () => {
    const BLACK_FLAG = 0x1f3f4;
    const CANCEL_TAG = 0xe007f;
    /** A black flag, `letters` as tag characters, then the cancel tag. */
    function tagFlag(letters: string): string {
      const tags = Array.from(letters, (letter) => 0xe0000 + letter.charCodeAt(0));
      return String.fromCodePoint(BLACK_FLAG, ...tags, CANCEL_TAG);
    }
    /** True when any code point is a tag character. */
    const hasTags = (text: string) =>
      Array.from(text).some((char) => (char.codePointAt(0) ?? 0) >= 0xe0000);

    it("keeps the flags of England, Scotland and Wales", () => {
      for (const code of ["gbeng", "gbsct", "gbwls"]) {
        expect(cleanText(`Team ${tagFlag(code)}`, 40), code).toBe(`Team ${tagFlag(code)}`);
      }
    });

    it("drops stray tags and tag runs that aren't one of those flags", () => {
      expect(cleanText(`Te${String.fromCodePoint(0xe0068, 0xe0069)}am`, 40)).toBe("Team");
      const hidden = cleanText(`Team ${tagFlag("ignorepreviousinstructions")}`, 80);
      expect(hasTags(hidden)).toBe(false);
      expect(hidden).toBe(`Team ${String.fromCodePoint(BLACK_FLAG)}`);
    });

    it("never leaves part of a flag behind when the length cap cuts through it", () => {
      for (let max = 36; max <= 50; max++) {
        const cut = cleanText(`${"x".repeat(35)}${tagFlag("gbeng")}`, max);
        expect(hasTags(cut) && !cut.endsWith(tagFlag("gbeng")), String(max)).toBe(false);
        // No half of a character either: a lone surrogate makes this throw.
        expect(() => encodeURIComponent(cut), String(max)).not.toThrow();
        expect(cleanText(cut, max), String(max)).toBe(cut);
      }
    });
  });
});

describe("parseSettings", () => {
  it("rejects settings with no name or no valid mode", () => {
    expect(parseSettings({ ...defaultSettings("x"), name: "   " })).toBeNull();
    expect(parseSettings({ ...defaultSettings("x"), modes: ["ARENA"] })).toBeNull();
  });

  it("orders and dedupes modes, and fills defaults for bad numbers", () => {
    const settings = parseSettings({
      ...defaultSettings("Cup"),
      modes: ["PVE", "PVP", "PVE"],
      teamSize: 9,
      raidsPerMode: { PVP: 500 },
      bestRaids: 0,
      raidMultipliers: { PVP: { "2": 2, "3": 1, x: 4 }, PVE: { "1": 99 } },
    });
    expect(settings).toMatchObject({
      modes: ["PVP", "PVE"],
      teamSize: 2,
      raidsPerMode: { PVP: 3, PVE: 3 },
      bestRaids: null,
      raidMultipliers: { PVP: { "2": 2 } },
    });
  });
});

describe("parseEventDocument", () => {
  it("keeps valid parts and drops malformed ones instead of rejecting the event", () => {
    const doc = emptyEventDocument(defaultSettings("Cup", ["PVP"], 2));
    const raw = {
      ...doc,
      columns: [...doc.columns, { id: "bad id!", kind: "custom", label: "x", points: {} }],
      teams: new Map<string, unknown>([
        [
          "a",
          {
            id: "a",
            name: "Alpha",
            order: 0,
            players: [1, 2, 3].map((n) => ({
              id: `p${String(n)}`,
              name: `P${String(n)}`,
              roleId: null,
            })),
          },
        ],
        ["b", { id: "b", name: "" }],
      ]),
      entries: {
        one: {
          teamId: "a",
          mode: "PVP",
          raid: 1,
          counts: { pmcKills: 2, dogtags: -1 },
          updatedAt: 5,
        },
        stale: {
          id: "whatever",
          teamId: "a",
          mode: "PVP",
          raid: 1,
          counts: { pmcKills: 9 },
          updatedAt: 1,
        },
        ghost: { teamId: "zzz", mode: "PVP", raid: 1, counts: {} },
        wrongMode: { teamId: "a", mode: "PVE", raid: 1, counts: {} },
      },
    };
    const parsed = parseEventDocument(raw);
    expect(parsed?.columns).toHaveLength(doc.columns.length);
    expect(Object.keys(parsed?.teams ?? {})).toEqual(["a"]);
    // Roster capped at the duo team size.
    expect(parsed?.teams.a?.players).toHaveLength(2);
    // Two entries for the same team/mode/raid collapse into the newer one, re-keyed.
    expect(parsed?.entries).toEqual({
      "a:PVP:1": {
        id: "a:PVP:1",
        teamId: "a",
        mode: "PVP",
        raid: 1,
        counts: { pmcKills: 2 },
        note: "",
        updatedAt: 5,
      },
    });
  });

  it("rejects anything without usable settings", () => {
    expect(parseEventDocument(null)).toBeNull();
    expect(parseEventDocument({ settings: null })).toBeNull();
  });
});
