import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearHideoutManagementLevels,
  hideoutManagementKey,
  parseHideoutManagementLevel,
  saveHideoutManagementLevel,
  useHideoutManagementLevel,
} from "./flea-discount-storage";

beforeEach(() => {
  clearHideoutManagementLevels();
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("hideoutManagementKey", () => {
  it("has one key per profile and mode, and one per mode with no profile", () => {
    expect(hideoutManagementKey("main", "PVP")).toBe(
      "tarkovguides.flea-fee-hideout-management.main.PVP",
    );
    expect(hideoutManagementKey(null, "PVE")).toBe("tarkovguides.flea-fee-hideout-management.PVE");
  });
});

describe("clearHideoutManagementLevels", () => {
  it("removes one profile's levels in every mode, or every level", () => {
    saveHideoutManagementLevel("main", "PVP", 51);
    saveHideoutManagementLevel("main", "PVE", 30);
    saveHideoutManagementLevel("alt", "PVP", 5);
    saveHideoutManagementLevel(null, "PVP", 10);

    clearHideoutManagementLevels("main");

    expect(window.localStorage.getItem(hideoutManagementKey("main", "PVP"))).toBeNull();
    expect(window.localStorage.getItem(hideoutManagementKey("main", "PVE"))).toBeNull();
    expect(window.localStorage.getItem(hideoutManagementKey("alt", "PVP"))).toBe("5");
    expect(window.localStorage.getItem(hideoutManagementKey(null, "PVP"))).toBe("10");

    clearHideoutManagementLevels();

    expect(window.localStorage.getItem(hideoutManagementKey("alt", "PVP"))).toBeNull();
    expect(window.localStorage.getItem(hideoutManagementKey(null, "PVP"))).toBeNull();
  });

  it("updates a mounted reader", () => {
    saveHideoutManagementLevel("main", "PVP", 51);
    const { result } = renderHook(() => useHideoutManagementLevel("main", "PVP"));
    expect(result.current).toBe(51);

    act(() => {
      clearHideoutManagementLevels("main");
    });

    expect(result.current).toBe(0);
  });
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
    const key = hideoutManagementKey(null, "PVP");
    saveHideoutManagementLevel(null, "PVP", 60);
    expect(window.localStorage.getItem(key)).toBe("51");
    saveHideoutManagementLevel(null, "PVP", -3);
    expect(window.localStorage.getItem(key)).toBe("0");
    saveHideoutManagementLevel(null, "PVP", 12.8);
    expect(window.localStorage.getItem(key)).toBe("12");
    saveHideoutManagementLevel(null, "PVP", Number.NaN);
    expect(window.localStorage.getItem(key)).toBe("0");
  });
});

describe("useHideoutManagementLevel", () => {
  it("is 0 until saved, then follows saves for its own mode only", () => {
    const pvp = renderHook(() => useHideoutManagementLevel(null, "PVP"));
    const pve = renderHook(() => useHideoutManagementLevel(null, "PVE"));
    expect(pvp.result.current).toBe(0);

    act(() => {
      saveHideoutManagementLevel(null, "PVP", 33);
    });

    expect(pvp.result.current).toBe(33);
    expect(pve.result.current).toBe(0);
  });

  it("keeps each profile's level apart, and apart from the no-profile level", () => {
    const main = renderHook(() => useHideoutManagementLevel("main", "PVP"));
    const alt = renderHook(() => useHideoutManagementLevel("alt", "PVP"));
    const none = renderHook(() => useHideoutManagementLevel(null, "PVP"));

    act(() => {
      saveHideoutManagementLevel("main", "PVP", 51);
      saveHideoutManagementLevel("alt", "PVP", 5);
    });

    expect(main.result.current).toBe(51);
    expect(alt.result.current).toBe(5);
    expect(none.result.current).toBe(0);
  });

  it("uses the no-profile level until the profile saves its own", () => {
    saveHideoutManagementLevel(null, "PVP", 40);
    const { result } = renderHook(() => useHideoutManagementLevel("main", "PVP"));
    expect(result.current).toBe(40);

    act(() => {
      saveHideoutManagementLevel("main", "PVP", 0);
    });

    expect(result.current).toBe(0);
  });

  it("keeps working this visit when storage throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useHideoutManagementLevel(null, "PVE"));

    act(() => {
      saveHideoutManagementLevel(null, "PVE", 20);
    });

    expect(result.current).toBe(20);
  });
});
