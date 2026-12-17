import { describe, expect, it } from "vitest";

import robots from "./robots";

describe("robots", () => {
  it("allows every page and keeps crawlers out of the API routes", () => {
    expect(robots()).toEqual({
      rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    });
  });
});
