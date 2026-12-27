import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  MODIFIER_CATEGORIES,
  MODIFIER_CLASHES,
  MODIFIER_SHARE_SLOTS,
  SEASONAL_MODIFIERS,
} from "./seasonal-modifiers";

const byId = new Map(SEASONAL_MODIFIERS.map((modifier) => [modifier.id, modifier]));

describe("SEASONAL_MODIFIERS", () => {
  it("matches the Season 2 lists: 6 global, 31 positive, 25 negative", () => {
    const count = (kind: string) => SEASONAL_MODIFIERS.filter((m) => m.kind === kind).length;
    expect([count("global"), count("positive"), count("negative")]).toEqual([6, 31, 25]);
  });

  // The values the in-game screen (1.4.0.0.49581) changed from the announcement.
  it.each([
    ["extrovert", 1],
    ["deadline", 3],
    ["exhaustion", 4],
    ["personality-vacuum", 5],
    ["cold-blooded", -2],
    ["prodigy", -3],
    ["peacekeepers-insurance", -3],
  ])("uses the in-game points for %s", (id, points) => {
    expect(byId.get(id)?.points).toBe(points);
  });

  it("uses the in-game wording where it changed", () => {
    const effects = (id: string) => byId.get(id)?.effects.join(" ") ?? "";
    expect(effects("introvert")).toContain("when playing solo in raids");
    expect(effects("extrovert")).toContain("when playing solo in raids");
    expect(effects("juice-time")).toContain("Russian Army Pineapple Juice");
    expect(effects("refs-builders")).toContain("except the Stash");
    expect(effects("safecracker")).toContain("40% chance");
  });

  it("lists each personal column cheapest first, like the in-game screen", () => {
    for (const kind of ["positive", "negative"]) {
      const sizes = SEASONAL_MODIFIERS.filter((m) => m.kind === kind).map((m) =>
        Math.abs(m.points),
      );
      expect(sizes, kind).toEqual([...sizes].sort((a, b) => a - b));
    }
  });

  it("uses unique ids", () => {
    expect(byId.size).toBe(SEASONAL_MODIFIERS.length);
  });

  it("signs points by kind: costs negative, gains positive, globals zero", () => {
    for (const modifier of SEASONAL_MODIFIERS) {
      if (modifier.kind === "positive") expect(modifier.points, modifier.id).toBeLessThan(0);
      if (modifier.kind === "negative") expect(modifier.points, modifier.id).toBeGreaterThan(0);
      if (modifier.kind === "global") expect(modifier.points, modifier.id).toBe(0);
    }
  });

  it("has an icon file for every modifier, tarkov.dev's for returning ones", () => {
    for (const modifier of SEASONAL_MODIFIERS) {
      expect(existsSync(join(process.cwd(), "public", modifier.icon)), modifier.id).toBe(true);
      expect(modifier.icon.endsWith(modifier.returning ? ".webp" : ".png"), modifier.id).toBe(true);
    }
  });
});

describe("MODIFIER_CATEGORIES", () => {
  it("only lists real modifiers, each once per category", () => {
    for (const category of MODIFIER_CATEGORIES) {
      expect(new Set(category.members).size, category.id).toBe(category.members.length);
      for (const id of category.members) expect(byId.has(id), `${category.id}: ${id}`).toBe(true);
    }
  });

  it("puts every modifier in at least one category", () => {
    const covered = new Set(MODIFIER_CATEGORIES.flatMap((category) => category.members));
    for (const modifier of SEASONAL_MODIFIERS)
      expect(covered.has(modifier.id), modifier.id).toBe(true);
  });
});

describe("MODIFIER_SHARE_SLOTS", () => {
  // A retired modifier's slot is null, so this still passes after a
  // modifier is dropped the right way.
  it("gives every personal modifier exactly one slot, and nothing else a slot", () => {
    const personal = SEASONAL_MODIFIERS.filter((modifier) => modifier.kind !== "global");
    const live = MODIFIER_SHARE_SLOTS.filter((id) => id !== null);
    expect(new Set(live).size).toBe(live.length);
    expect([...live].sort()).toEqual(personal.map((m) => m.id).sort());
  });

  // Shared links store these positions. If this fails, a slot was moved or
  // removed: put it back and add new modifiers at the end instead. Retiring
  // a modifier means changing its entry here to null too.
  it("never reorders or removes the published slots", () => {
    const published = [
      "lockpicker",
      "introvert",
      "tap-rack-roll",
      "enhanced-secure-container",
      "fast-crafting",
      "refs-builders",
      "kleptomaniac",
      "friends-extract",
      "heavyweight",
      "cold-blooded",
      "advanced-hideout",
      "peacekeepers-insurance",
      "marathon-runner",
      "safecracker",
      "bushborne",
      "juice-time",
      "sailors-nostalgia",
      "youth",
      "street-tax",
      "the-tarkov-shooter",
      "diet",
      "hercules",
      "sprinter",
      "thrombophilia",
      "prodigy",
      "hypodipsia",
      "polyphagia",
      "sturdy-bones",
      "average",
      "kappa-protocol",
      "lucky",
      "extrovert",
      "schizo",
      "no-repairs",
      "loose-tongue",
      "three-fingered",
      "no-love-from-fence",
      "zero-to-hero",
      "shaky-aim",
      "no-scav-runs",
      "deadline",
      "coagulopathy",
      "hemophilia",
      "osteoporosis",
      "exhaustion",
      "well-that-hurt",
      "incompetent",
      "polydipsia",
      "chronic-fatigue-syndrome",
      "personality-vacuum",
      "dr-jekyll",
      "allergic",
      "broken-secure-container",
      "no-flea-market",
      "third-leg",
      "unlucky",
    ];
    expect(MODIFIER_SHARE_SLOTS.slice(0, published.length)).toEqual(published);
  });
});

describe("MODIFIER_CLASHES", () => {
  it("pairs two different personal modifiers, never the same pair twice", () => {
    const seen = new Set<string>();
    for (const clash of MODIFIER_CLASHES) {
      expect(clash.a).not.toBe(clash.b);
      for (const id of [clash.a, clash.b]) {
        expect(byId.get(id)?.kind, id).toMatch(/positive|negative/);
      }
      const key = [clash.a, clash.b].sort().join("+");
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  it("gives every guess a reason and keeps Season 1 pairs to returning modifiers", () => {
    for (const clash of MODIFIER_CLASHES) {
      if (clash.source === "guess") expect(clash.reason, `${clash.a}+${clash.b}`).toBeTruthy();
      if (clash.source === "season1") {
        expect(byId.get(clash.a)?.returning && byId.get(clash.b)?.returning).toBe(true);
      }
    }
  });
});
