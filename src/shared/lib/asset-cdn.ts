/**
 * Prefixes a local `public/` path with the static-asset CDN origin, read
 * from `NEXT_PUBLIC_ASSET_CDN_URL`. Set in Vercel (Production and Preview)
 * to the Cloudflare R2 bucket's domain, so production loads map images,
 * PvP guide videos and the other `public/images` assets from R2; unset
 * locally and in tests, where every caller resolves to the plain local URL.
 * `public/maps` and `public/videos` are kept out of Vercel deployments
 * (`.vercelignore`), so on Vercel those only exist on R2, and the build
 * fails without this variable (`next.config.ts`). A new file under
 * `public/` must be uploaded to R2 too.
 *
 * @param version Appended as `?v=` on the CDN URL only, for an image overwritten under the same name (a recaptured community screenshot, versioned by a hash of its bytes): Vercel keeps each optimized copy for 31 days (`images.minimumCacheTTL`), so a new version needs a new URL. Locally it's left off, since `next/image` refuses a local query string that `images.localPatterns` doesn't allow.
 */
export function assetPath(localPath: string, version?: string): string {
  const base = process.env.NEXT_PUBLIC_ASSET_CDN_URL;
  if (!base) return localPath;
  return `${base}${localPath}${version ? assetVersionSearch(version) : ""}`;
}

/**
 * The query string {@link assetPath} adds for a version. `next.config.ts`
 * allows exactly these strings in `images.remotePatterns`, so the image
 * optimizer refuses any other query (each new one would cost a billed
 * transformation). Built with `URLSearchParams` so it is encoded exactly
 * the way the optimizer's URL parser reports it back (`url.search`), which
 * is what the pattern is compared against.
 */
export function assetVersionSearch(version: string): string {
  return `?${new URLSearchParams({ v: version }).toString()}`;
}
