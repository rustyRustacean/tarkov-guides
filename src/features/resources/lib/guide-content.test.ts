import { describe, expect, it } from "vitest";

import { GUIDE_SOURCES } from "../data/guide-sources";
import { HOSTED_RESOURCES } from "../data/resources";

import { CITE_PATTERN, collectCitations } from "./guide-citations";
import {
  GUIDE_SLUGS,
  getGuideChapter,
  getGuideChapters,
  getGuideChapterSlugs,
} from "./guide-content";

const hiddenMechanics = getGuideChapters("hidden-mechanics");

/** Every chapter of every guide, its slug prefixed with the guide's so failures name both. */
const chapters = GUIDE_SLUGS.flatMap((guide) =>
  getGuideChapters(guide).map((chapter) => ({ ...chapter, slug: `${guide}/${chapter.slug}` })),
);

describe("GUIDE_SLUGS", () => {
  it("matches the hosted resources of kind guide", () => {
    const guides = HOSTED_RESOURCES.filter((resource) => resource.kind === "guide");
    expect(guides.map((resource) => resource.slug).sort()).toEqual([...GUIDE_SLUGS].sort());
  });

  it("has at least one chapter, with a unique frontmatter order, in every guide", () => {
    for (const guide of GUIDE_SLUGS) {
      const orders = getGuideChapters(guide).map((chapter) => chapter.frontmatter.order);
      expect(orders.length, guide).toBeGreaterThan(0);
      expect(new Set(orders).size, guide).toBe(orders.length);
    }
  });
});

describe("getGuideChapters", () => {
  it("reads every Hidden Mechanics chapter in frontmatter order", () => {
    expect(hiddenMechanics.map((chapter) => chapter.slug)).toEqual([
      "ai-vision",
      "hitboxes-and-damage",
      "penetration",
      "explosives",
      "map-hazards",
      "frame-rate",
    ]);
  });

  it("reads the Sherpa Guide chapters in session order", () => {
    expect(getGuideChapters("sherpa-guide").map((chapter) => chapter.slug)).toEqual([
      "intro-questions",
      "pre-raid",
      "approaching-a-raid",
      "during-the-raid",
      "post-raid",
    ]);
  });

  it("parses complete frontmatter and strips it from the body", () => {
    for (const { slug, frontmatter, content, readingTimeMinutes } of chapters) {
      expect(frontmatter.title, slug).toBeTruthy();
      expect(frontmatter.description, slug).toBeTruthy();
      expect(frontmatter.publishedAt, slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(frontmatter.updatedAt, slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(content, slug).not.toMatch(/^---/);
      expect(readingTimeMinutes, slug).toBeGreaterThan(0);
    }
  });

  it("lists the same slugs as getGuideChapterSlugs", () => {
    for (const guide of GUIDE_SLUGS) {
      expect(getGuideChapterSlugs(guide).slice().sort(), guide).toEqual(
        getGuideChapters(guide)
          .map((chapter) => chapter.slug)
          .sort(),
      );
    }
  });
});

describe("getGuideChapter", () => {
  it("returns a chapter with its position and neighbours", () => {
    const found = getGuideChapter("hidden-mechanics", "hitboxes-and-damage");
    expect(found?.index).toBe(1);
    expect(found?.previous?.slug).toBe("ai-vision");
    expect(found?.next?.slug).toBe("penetration");
  });

  it("has no previous for the first chapter and no next for the last", () => {
    expect(getGuideChapter("hidden-mechanics", "ai-vision")?.previous).toBeUndefined();
    expect(getGuideChapter("hidden-mechanics", "frame-rate")?.next).toBeUndefined();
  });

  it("returns undefined for an unknown chapter", () => {
    expect(getGuideChapter("hidden-mechanics", "nope")).toBeUndefined();
  });
});

describe("guide chapter content", () => {
  it("writes every <Cite> in the one form the citation scan reads", () => {
    for (const { slug, content } of chapters) {
      const tags = content.match(/<Cite\b/g)?.length ?? 0;
      const parsed = [...content.matchAll(CITE_PATTERN)].length;
      expect(parsed, slug).toBe(tags);
    }
  });

  it("cites only registered sources, and every registered source somewhere", () => {
    const registered = new Set(GUIDE_SOURCES.map((source) => source.id));
    const cited = new Set<string>();
    for (const { slug, content } of chapters) {
      for (const { id } of collectCitations(content)) {
        expect(registered.has(id), `${slug} cites unknown source "${id}"`).toBe(true);
        cited.add(id);
      }
    }
    expect([...registered].filter((id) => !cited.has(id))).toEqual([]);
  });

  // Hidden Mechanics retells outside research, so every chapter must credit it. Other guides
  // (the Sherpa Guide teaches the team's own methods) may cite nothing.
  it("cites at least one source in every Hidden Mechanics chapter", () => {
    for (const { slug, content } of hiddenMechanics) {
      expect(collectCitations(content).length, slug).toBeGreaterThan(0);
    }
  });

  it("never uses em or en dashes, or a spaced hyphen as a dash", () => {
    for (const { slug, content, frontmatter } of chapters) {
      const text = `${frontmatter.title}\n${frontmatter.description}\n${content}`;
      expect(text, slug).not.toMatch(/[\u2013\u2014]/);
      // List bullets and table separator rows (`| --- |`) are markdown, not punctuation.
      const prose = text.replace(/^[ \t]*- /gm, "").replace(/^\|[\s|:-]+\|\r?$/gm, "");
      expect(prose, slug).not.toMatch(/[ \t]-[ \t]/);
    }
  });
});
