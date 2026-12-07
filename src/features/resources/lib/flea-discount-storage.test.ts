import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  hideoutManagementKey,
  parseHideoutManagementLevel,
  saveHideoutManagementLevel,
  useHideoutManagementLevel,
} from "./flea-discount-storage";

beforeEach(() => {
  saveHideoutManagementLevel("PVP", 0);
  saveHideoutManagementLevel("PVE", 0);
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("parseHideoutManagementLevel", () => {
  it("reads a whole level", () => {
    expect(parseHideoutManagementLevel("0")).toBe(0);
    expect(parseHideoutManagementLevel("27")).toBe(27);
    expect(parseHideoutManagementLevel("51")).toBe(51);
  });

  it("caps a level above the max", () => {
    expect(parseHideoutManagementLevel("99")).toBe(51);
  });

  it("treats empty, negative, fractional or junk values as 0", () => {
    expect(parseHideoutManagementLevel("")).toBe(0);
    expect(parseHideoutManagementLevel("-5")).toBe(0);
    expect(parseHideoutManagementLevel("10.5")).toBe(0);
    expect(parseHideoutManagementLevel("abc")).toBe(0);
    expect(parseHideoutManagementLevel(" 7")).toBe(0);
  });
});

describe("saveHideoutManagementLevel", () => {
  it("clamps and floors before saving", () => {
    saveHideoutManagementLevel("PVP", 60);
    expect(window.localStorage.getItem(hideoutManagementKey("PVP"))).toBe("51");
    saveHideoutManagementLevel("PVP", -3);
    expect(window.localStorage.getItem(hideoutManagementKey("PVP"))).toBe("0");
    saveHideoutManagementLevel("PVP", 12.8);
    expect(window.localStorage.getItem(hideoutManagementKey("PVP"))).toBe("12");
    saveHideoutManagementLevel("PVP", Number.NaN);
    expect(window.localStorage.getItem(hideoutManagementKey("PVP"))).toBe("0");
  });
});

describe("useHideoutManagementLevel", () => {
  it("is 0 until saved, then follows saves for its own mode only", () => {
    const pvp = renderHook(() => useHideoutManagementLevel("PVP"));
    const pve = renderHook(() => useHideoutManagementLevel("PVE"));
    expect(pvp.result.current).toBe(0);

    act(() => {
      saveHideoutManagementLevel("PVP", 33);
    });

    expect(pvp.result.current).toBe(33);
    expect(pve.result.current).toBe(0);
  });

  it("keeps working this visit when storage throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useHideoutManagementLevel("PVE"));

    act(() => {
      saveHideoutManagementLevel("PVE", 20);
    });

    expect(result.current).toBe(20);
  });
});
