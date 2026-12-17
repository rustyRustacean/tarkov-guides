import type { MetadataRoute } from "next";

/**
 * Served as `/robots.txt`. Every page stays crawlable; only the API routes
 * are off limits. Crawlers that run the page's JavaScript were downloading
 * the full game dataset from `/api/tarkov-data` (11 MB before compression),
 * which counts against the site's Vercel quotas while adding nothing a
 * search index needs. Trade-off, accepted: a search engine renders the
 * game-data pages (Progress Tracker, Maps) without their data. Once the
 * dataset moves to the R2 CDN, it no longer comes from `/api/` at all.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: "/api/",
    },
  };
}
