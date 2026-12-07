import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLocalStorageStore } from "./local-storage-store";

const KEY = "tarkovguides.test.store.v1";

describe("createLocalStorageStore", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads what another tab wrote after this tab's own write, with nothing subscribed", () => {
    const store = createLocalStorageStore(KEY);
    store.write("mine");
    // Another tab's write: no storage event reaches a tab with no subscriber listening.
    window.localStorage.setItem(KEY, "theirs");
    expect(store.read()).toBe("theirs");
  });

  it("keeps the value in memory for the visit when storage refuses writes", () => {
    const store = createLocalStorageStore(KEY);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    store.write("kept");
    expect(store.read()).toBe("kept");
  });

  it("goes back to storage once a write succeeds again", () => {
    const store = createLocalStorageStore(KEY);
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    store.write("memory only");
    setItem.mockRestore();
    store.write("saved");
    window.localStorage.setItem(KEY, "theirs");
    expect(store.read()).toBe("theirs");
  });

  it("reads an empty string when storage is unreadable and nothing was written", () => {
    const store = createLocalStorageStore(KEY);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(store.read()).toBe("");
  });
});
