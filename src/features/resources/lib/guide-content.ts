import "server-only";

import fs from "node:fs";
import path from "node:path";

import matter from "gray-matter";
import readingTime from "reading-time";

/** Frontmatter for one guide chapter's MDX file. */
interface GuideChapterFrontmatter {
  title: string;
  description: string;
  /** Sort key within the guide; unique per guide. */
  order: number;
  publishedAt: string;
  updatedAt: string;
}

/** One guide chapter's raw MDX body plus its parsed frontmatter. */
export interface GuideChapter {
  slug: string;
  frontmatter: GuideChapterFrontmatter;
  /** MDX body with the frontmatter stripped, compiled on demand by `lib/guide-mdx.tsx`. */
  content: string;
  readingTimeMinutes: number;
}

/**
 * Every hosted guide with chapters on disk. Each slug matches a `kind: "guide"`
 * entry in `data/resources.ts` and a folder of chapters at
 * `content/{slug}/*.mdx`; `guide-content.test.ts` checks both.
 */
export const GUIDE_SLUGS = ["hidden-mechanics", "sherpa-guide"] as const;

/** A hosted guide's slug, so a typo in a route fails typecheck rather than reading a missing folder. */
export type GuideSlug = (typeof GUIDE_SLUGS)[number];

/**
 * Reads a guide's chapters from `content/{guide}/*.mdx`. Mirrors
 * `pvp-guide/lib/tutorial-content.ts`: frontmatter and a reading-time
 * estimate only, so listing pages never pay for an MDX compile.
 */
const CONTENT_ROOT = path.join(process.cwd(), "src/features/resources/content");

function contentDir(guide: GuideSlug): string {
  return path.join(CONTENT_ROOT, guide);
}

/** The body without self-closing JSX tags (citations, diagrams) or link targets, so reading time counts only prose. */
function proseOnly(content: string): string {
  return content.replace(/<[^>]*\/>/g, "").replace(/\]\([^)]*\)/g, "]");
}

function readChapter(guide: GuideSlug, slug: string): GuideChapter {
  const { data, content } = matter(
    fs.readFileSync(path.join(contentDir(guide), `${slug}.mdx`), "utf8"),
  );
  return {
    slug,
    frontmatter: data as GuideChapterFrontmatter,
    content,
    readingTimeMinutes: Math.max(1, Math.round(readingTime(proseOnly(content)).minutes)),
  };
}

/** Every chapter slug in a guide, from the `.mdx` filenames. */
export function getGuideChapterSlugs(guide: GuideSlug): readonly string[] {
  return fs
    .readdirSync(contentDir(guide))
    .filter((file) => file.endsWith(".mdx"))
    .map((file) => file.replace(/\.mdx$/, ""));
}

/** Every chapter in a guide, sorted by frontmatter `order`. */
export function getGuideChapters(guide: GuideSlug): readonly GuideChapter[] {
  return getGuideChapterSlugs(guide)
    .map((slug) => readChapter(guide, slug))
    .sort((a, b) => a.frontmatter.order - b.frontmatter.order);
}

/** One chapter, its zero-based position in reading order, and its neighbours, or `undefined` for an unknown slug. */
export function getGuideChapter(
  guide: GuideSlug,
  slug: string,
):
  | {
      chapter: GuideChapter;
      index: number;
      previous: GuideChapter | undefined;
      next: GuideChapter | undefined;
    }
  | undefined {
  const chapters = getGuideChapters(guide);
  const index = chapters.findIndex((chapter) => chapter.slug === slug);
  const chapter = chapters[index];
  if (!chapter) return undefined;
  return { chapter, index, previous: chapters[index - 1], next: chapters[index + 1] };
}
