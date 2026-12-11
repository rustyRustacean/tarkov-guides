import { describe, expect, it } from "vitest";

import { checkRateLimit, clientIpFrom, knownClientIp } from "./rate-limit";

describe("checkRateLimit", () => {
  it("allows calls up to the max within the window", () => {
    const key = "test-key-a";
    expect(checkRateLimit(key, 3, 1000, 0)).toBe(true);
    expect(checkRateLimit(key, 3, 1000, 100)).toBe(true);
    expect(checkRateLimit(key, 3, 1000, 200)).toBe(true);
  });

  it("blocks once the max is exceeded within the window", () => {
    const key = "test-key-b";
    expect(checkRateLimit(key, 2, 1000, 0)).toBe(true);
    expect(checkRateLimit(key, 2, 1000, 100)).toBe(true);
    expect(checkRateLimit(key, 2, 1000, 200)).toBe(false);
  });

  it("resets the count once the window elapses", () => {
    const key = "test-key-c";
    expect(checkRateLimit(key, 1, 1000, 0)).toBe(true);
    expect(checkRateLimit(key, 1, 1000, 500)).toBe(false);
    expect(checkRateLimit(key, 1, 1000, 1000)).toBe(true);
  });

  it("tracks separate keys independently", () => {
    expect(checkRateLimit("test-key-d1", 1, 1000, 0)).toBe(true);
    expect(checkRateLimit("test-key-d2", 1, 1000, 0)).toBe(true);
  });
});

describe("knownClientIp", () => {
  it("is the first forwarded entry, or null when there's no usable one", () => {
    const withHeader = (value: string) =>
      new Request("https://example.com", { headers: { "x-forwarded-for": value } });
    expect(knownClientIp(withHeader("1.2.3.4, 5.6.7.8"))).toBe("1.2.3.4");
    expect(knownClientIp(withHeader(""))).toBeNull();
    expect(knownClientIp(withHeader(" , 5.6.7.8"))).toBeNull();
    expect(knownClientIp(new Request("https://example.com"))).toBeNull();
  });

  it("reduces an IPv6 address to its /64, since one subscriber holds the whole block", () => {
    const from = (value: string) =>
      knownClientIp(new Request("https://example.com", { headers: { "x-forwarded-for": value } }));
    const network = "2001:db8:85a3:1::/64";
    expect(from("2001:db8:85a3:1:aaaa:bbbb:cccc:1")).toBe(network);
    expect(from("2001:DB8:85A3:0001:ffff::2")).toBe(network);
    expect(from("2001:db8:85a3:1::3, 10.0.0.1")).toBe(network);
    expect(from("2001:db8:85a3:2::1")).toBe("2001:db8:85a3:2::/64");
    // Compressed zeros, a zone id, and an IPv4 address written as IPv6.
    expect(from("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(from("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
    expect(from("::ffff:198.51.100.7")).toBe("198.51.100.7");
    // Anything that doesn't parse is kept as sent.
    expect(from("not:an:ip::address:at:all:x")).toBe("not:an:ip::address:at:all:x");
  });
});

describe("clientIpFrom", () => {
  it("reads the first entry of x-forwarded-for", () => {
    const request = new Request("https://example.com", {
      headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
    });
    expect(clientIpFrom(request)).toBe("1.2.3.4");
  });

  it("falls back to a constant when the header is absent or empty", () => {
    expect(clientIpFrom(new Request("https://example.com"))).toBe("unknown");
    const empty = new Request("https://example.com", { headers: { "x-forwarded-for": "" } });
    expect(clientIpFrom(empty)).toBe("unknown");
  });
});
