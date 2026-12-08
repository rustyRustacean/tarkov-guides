import communityPreviews from "./src/features/resources/data/community-previews.json";
import { assetVersionSearch } from "./src/shared/lib/asset-cdn";

import type { NextConfig } from "next";

/**
 * Deliberately not `immutable`/a 1-year `max-age`: unlike `_next/static`'s
 * content-hashed build output, files under `public/` here keep their plain
 * filename across content changes (verified in practice - the pvp-guide
 * video assets have already been overwritten in place, same filename, more
 * than once) so a fully immutable cache would leave returning visitors
 * stuck with stale/wrong content for the whole cache lifetime with zero
 * revalidation. 1 day gives a real repeat-visit bandwidth win while
 * bounding worst-case staleness after an in-place swap to about a day;
 * `must-revalidate` stops a stale entry from being served indefinitely past
 * that. Swap to a cache-busting query string or rename the file for any
 * future change that needs to bypass this immediately.
 */
const STATIC_ASSET_CACHE_CONTROL = "public, max-age=86400, must-revalidate";

const isDev = process.env.NODE_ENV === "development";

/**
 * The Cloudflare R2 CDN origin for map/video/image assets (see
 * `src/shared/lib/asset-cdn.ts`). Unset locally and in tests, where every
 * block below that references it falls back to serving `public/` directly.
 * Read here (not hardcoded) so `img-src`/`media-src`/`images.remotePatterns`
 * never drift out of sync with the actual runtime origin `assetPath()`
 * resolves against.
 */
const ASSET_CDN_URL = process.env.NEXT_PUBLIC_ASSET_CDN_URL;
const assetCdnHostname = ASSET_CDN_URL ? new URL(ASSET_CDN_URL).hostname : null;

/**
 * `.vercelignore` keeps `public/maps` and `public/videos` out of Vercel
 * deployments, so a Production or Preview build without the CDN origin
 * would ship a site whose maps and videos all 404. Fail that build instead.
 * Keyed on `VERCEL_ENV`, not `VERCEL`: the Vercel CLI also sets `VERCEL`
 * for a local `vercel dev`, which serves `public/` and has no CDN origin.
 */
const vercelEnv = process.env.VERCEL_ENV;
if ((vercelEnv === "production" || vercelEnv === "preview") && !ASSET_CDN_URL) {
  throw new Error(
    "NEXT_PUBLIC_ASSET_CDN_URL is not set for this Vercel environment. Maps and videos are only on the R2 asset CDN (see .vercelignore).",
  );
}

/**
 * `assetPath()` appends `/images/...` to the origin as plain text, and the
 * image patterns below match paths from the root, so a trailing slash or a
 * path prefix (`https://cdn.example.com/`) would break every optimized
 * image. Only a bare `https://` origin is accepted.
 */
if (ASSET_CDN_URL && !/^https:\/\/[^/?#]+$/.test(ASSET_CDN_URL)) {
  throw new Error(
    `NEXT_PUBLIC_ASSET_CDN_URL must be a bare https origin with no trailing slash or path, like https://cdn.example.com (got ${ASSET_CDN_URL}).`,
  );
}

/**
 * The CDN images `next/image` may optimize: anything under `/images/` with
 * no query string, plus each community screenshot at exactly its current
 * version (`assetPath(src, version)` in `CommunityPreviewCard`). Every
 * other path or query is refused, so nobody can spend the Hobby plan's
 * image transformations by requesting the same image under made-up URLs.
 */
const imageRemotePatterns = assetCdnHostname
  ? [
      {
        protocol: "https" as const,
        hostname: assetCdnHostname,
        pathname: "/images/**",
        search: "",
      },
      ...Object.values(communityPreviews).map((preview) => ({
        protocol: "https" as const,
        hostname: assetCdnHostname,
        pathname: preview.src,
        search: assetVersionSearch(preview.version),
      })),
    ]
  : [];

/**
 * Baseline CSP (pre-production security pass). `script-src`/`style-src`
 * need `'unsafe-inline'`: Next's App Router streams RSC hydration payloads
 * via per-request inline `<script>` tags it generates itself (not
 * attacker-controllable, but not something a static hash or header-based
 * CSP can allowlist either), and this site's own anti-FOUC theme-init
 * script (`src/app/theme-init-script.ts`, injected `beforeInteractive` in
 * `layout.tsx`) is likewise inline. Removing `'unsafe-inline'` requires
 * Next's nonce+proxy pattern (see `node_modules/next/dist/docs/01-app/
 * 02-guides/content-security-policy.md`), which forces every page into
 * dynamic rendering (no ISR/static generation) - a real regression against
 * this site's SSR/ISR architecture (`ARCHITECTURE.md`), so that's tracked
 * as a follow-up decision rather than silently adopted here. Every other
 * directive is scoped tight: no external script/object sources, and
 * `connect-src`/`img-src`/`frame-src` list only origins this app actually
 * talks to (tarkov.dev's asset CDN, the Fandom wiki API/CDN, Liveblocks'
 * realtime service, and the local companion app on loopback). `img-src`
 * additionally allows the R2 asset CDN origin (map/comparison-image/video-
 * poster `<img>` loads and Leaflet's `ImageOverlay`/tile `<img>`s all fetch
 * directly from it once `NEXT_PUBLIC_ASSET_CDN_URL` is set), and `media-src`
 * exists specifically for that origin too - CSP has no fetch-directive
 * fallback from `media-src` to `img-src`, only to `default-src` (`'self'`),
 * so without an explicit `media-src` here the PvP guide's `<video>` clips
 * would silently fail to load from the CDN despite `img-src` covering their
 * poster images just fine.
 *
 * `script-src` additionally allows `va.vercel-scripts.com` in dev only:
 * Vercel Web Analytics (`@vercel/analytics/next`, `layout.tsx`) loads its
 * debug script from that origin specifically in development (verified
 * against the installed package's own source,
 * `node_modules/@vercel/analytics/dist/next/index.mjs`'s `getScriptSrc`) -
 * in production it loads from same-origin `/_vercel/insights/script.js` and
 * beacons to `/_vercel/insights/view`, both already covered by 'self', so no
 * production CSP change was needed.
 */
const cspHeader = `
  default-src 'self';
  script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""};
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob: https://assets.tarkov.dev https://static.wikia.nocookie.net${ASSET_CDN_URL ? ` ${ASSET_CDN_URL}` : ""};
  media-src 'self'${ASSET_CDN_URL ? ` ${ASSET_CDN_URL}` : ""};
  font-src 'self';
  connect-src 'self' https://escapefromtarkov.fandom.com https://*.liveblocks.io wss://*.liveblocks.io http://127.0.0.1:*;
  frame-src 'self' masttarkov:;
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  frame-ancestors 'none';
  upgrade-insecure-requests;
`
  .replace(/\s{2,}/g, " ")
  .trim();

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: cspHeader },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  // No `includeSubDomains`: this app doesn't control every subdomain of its
  // parent domain, and HSTS's subdomain flag would force HTTPS on all of them
  // for every visitor here.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

const nextConfig: NextConfig = {
  devIndicators: false,
  images: {
    remotePatterns: imageRemotePatterns,
    /**
     * 31 days instead of Next 16's 4 hour default. The R2 CDN sends no
     * `Cache-Control`, so this alone sets how long Vercel keeps each
     * optimized copy, and at 4 hours crawler hits re-made the same few
     * images all month (4,035 of the Hobby plan's 5,000 transformations,
     * Nov 7 to Dec 7, 2026). There is no invalidation: an image replaced
     * on R2 under the same name keeps its old optimized copy for up to 31
     * days, so give a changed image a new filename or a version
     * (`assetPath(src, version)`, as the community screenshots do).
     */
    minimumCacheTTL: 2678400,
  },
  /**
   * The External Resources page became the community section of the
   * Resources hub (issue #68). Permanent, so links already shared on
   * Discord and Reddit, and search engines, follow it to the new URL.
   */
  redirects() {
    return Promise.resolve([
      { source: "/external-resources", destination: "/resources#community", permanent: true },
    ]);
  },
  /**
   * The asset folder rules only apply where `public/` itself serves those
   * files (local runs, or a deployment without the CDN); production loads
   * them from R2. They use `:path+` (one or more segments), not `:path*`:
   * `/maps/:path*` also matched the `/maps` page itself, so browsers kept
   * its HTML for a day and could load a page whose chunks a newer deploy
   * had already replaced.
   */
  headers() {
    return [
      {
        source: "/(.*)",
        headers: SECURITY_HEADERS,
      },
      {
        source: "/videos/:path+",
        headers: [{ key: "Cache-Control", value: STATIC_ASSET_CACHE_CONTROL }],
      },
      {
        source: "/maps/:path+",
        headers: [{ key: "Cache-Control", value: STATIC_ASSET_CACHE_CONTROL }],
      },
      {
        source: "/images/:path+",
        headers: [{ key: "Cache-Control", value: STATIC_ASSET_CACHE_CONTROL }],
      },
    ];
  },
};

export default nextConfig;
