/**
 * A simple in-memory, fixed-window rate limiter for the maps-session API
 * routes. Deliberately not a durable/shared store (e.g. Redis): this app has
 * no such infra today, and a solo hobby project doesn't need one yet.
 * Trade-off accepted: on Vercel's serverless platform this map isn't shared
 * across concurrent instances/cold starts, so it under-limits slightly at
 * scale rather than over-blocking a single legitimate user. Good enough as
 * the load-bearing defense against code-guessing (see `token/route.ts`'s doc
 * comment); swap for a durable store later if abuse is ever observed.
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/**
 * Past this many tracked keys, expired windows are swept so a long-lived
 * instance doesn't grow forever; at most once a minute, so a burst of new
 * callers doesn't turn every request into a scan that frees nothing.
 */
const SWEEP_ABOVE = 10_000;
const SWEEP_EVERY_MS = 60_000;
let lastSweep = -Infinity;

function sweepExpired(now: number): void {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) buckets.delete(key);
  }
}

/**
 * Returns `true` if the call identified by `key` is allowed under a
 * `max`-per-`windowMs` fixed window, incrementing its count as a side effect;
 * `false` if the window's quota is already used up. `now` is an injectable
 * parameter (defaults to `Date.now()`) purely so tests can control time
 * without `vi.useFakeTimers()`'s global side effects.
 */
export function checkRateLimit(
  key: string,
  max: number,
  windowMs: number,
  now: number = Date.now(),
): boolean {
  const bucket = buckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    if (!bucket && buckets.size >= SWEEP_ABOVE) sweepExpired(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= max) return false;
  bucket.count += 1;
  return true;
}

const HEX_GROUP = /^[0-9a-f]{1,4}$/;
const DOTTED_IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** The eight 16-bit groups of an IPv6 address, or `null` when `address` isn't one. */
function ipv6Groups(address: string): number[] | null {
  // A zone id (`%eth0`) names an interface on the sender's side, not part of the address.
  let text = (address.split("%")[0] ?? "").toLowerCase();
  // An IPv4 address in the last 32 bits (`::ffff:1.2.3.4`) becomes two hex groups.
  const lastColon = text.lastIndexOf(":");
  const dotted = DOTTED_IPV4.exec(text.slice(lastColon + 1));
  if (dotted) {
    const [a = 0, b = 0, c = 0, d = 0] = dotted.slice(1).map(Number);
    if ([a, b, c, d].some((octet) => octet > 255)) return null;
    text = `${text.slice(0, lastColon + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const groupsOf = (part: string) => (part === "" ? [] : part.split(":"));
  const head = groupsOf(halves[0] ?? "");
  const tail = halves.length === 2 ? groupsOf(halves[1] ?? "") : [];
  const missing = 8 - head.length - tail.length;
  // `::` stands for at least one group of zeros; without it, all eight must be written.
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array.from({ length: Math.max(missing, 0) }, () => "0"), ...tail];
  if (!groups.every((group) => HEX_GROUP.test(group))) return null;
  return groups.map((group) => parseInt(group, 16));
}

/**
 * What tells one client apart from another: an IPv4 address as it is, an
 * IPv6 address cut to its /64. One home or phone connection is given a
 * whole /64 and can send from any address in it, so counting full IPv6
 * addresses would let one person act as many (three reporters, say).
 * Anything that doesn't parse is returned unchanged.
 */
function clientNetwork(ip: string): string {
  if (!ip.includes(":")) return ip;
  const groups = ipv6Groups(ip);
  if (!groups) return ip;
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = groups;
  // An IPv4 address written as IPv6 (`::ffff:a.b.c.d`) is that IPv4 address.
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    return [g6 >> 8, g6 & 255, g7 >> 8, g7 & 255].join(".");
  }
  return `${[g0, g1, g2, g3].map((group) => group.toString(16)).join(":")}::/64`;
}

/**
 * The caller's IP from the standard reverse-proxy header (Vercel sets it
 * itself, overwriting anything the client sent), or `null` when there's no
 * usable value: no header, or an empty first entry. An IPv6 address comes
 * back as its /64 network (`2001:db8:1:2::/64`), since every address in it
 * belongs to the same subscriber; see {@link clientNetwork}.
 */
export function knownClientIp(request: Request): string | null {
  const first = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  return first === "" ? null : clientNetwork(first);
}

/** What {@link clientIpFrom} returns when the request carries no client IP. */
export const UNKNOWN_CLIENT_IP = "unknown";

/**
 * Best-effort caller IP for rate-limit keying. Falls back to a constant so
 * local dev (no proxy in front) still rate-limits per-process rather than
 * throwing. Anything that must tell callers apart (counting distinct
 * reporters) uses {@link knownClientIp} instead, since every request without
 * an IP shares this one value.
 */
export function clientIpFrom(request: Request): string {
  return knownClientIp(request) ?? UNKNOWN_CLIENT_IP;
}
