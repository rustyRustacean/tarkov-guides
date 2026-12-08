import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readStoredValue, writeStoredValue } from "@/shared/lib/persistence/local-storage-value";
import { useToastStore } from "@/shared/ui/toast/toast-store";

import { manualJsonAdapter } from "../persistence/manual-json-adapter";
import { clearProfileStorage, profileStorageKey } from "../persistence/profile-storage";
import { useProgressTrackerStore } from "../store";

import { useBackupRestore } from "./use-backup-restore";

import type { ProgressTrackerSnapshot } from "../persistence/types";

const initialState = useProgressTrackerStore.getInitialState();

function makeSnapshot(overrides: Partial<ProgressTrackerSnapshot> = {}): ProgressTrackerSnapshot {
  return {
    schemaVersion: 1,
    exportedAt: "2026-01-01T00:00:00.000Z",
    profiles: [{ id: "p1", name: "Imported", face: null }],
    activeProfileId: "p1",
    activeMode: "PVP",
    progressByProfile: {},
    autoStartNext: true,
    ...overrides,
  };
}

beforeEach(() => {
  useProgressTrackerStore.setState(initialState, true);
  useToastStore.setState({ toast: null });
  clearProfileStorage();
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useBackupRestore", () => {
  it("exportBackup writes a snapshot of the current state and toasts", () => {
    const writeSpy = vi.spyOn(manualJsonAdapter, "write").mockResolvedValue(undefined);
    useProgressTrackerStore
      .getState()
      .createProfile({ name: "PMC", mode: "PVP", faction: "BEAR", face: null });

    const { result } = renderHook(() => useBackupRestore());
    act(() => {
      result.current.exportBackup();
    });

    expect(writeSpy).toHaveBeenCalledOnce();
    const snapshot = writeSpy.mock.calls[0]?.[0];
    expect(snapshot?.profiles).toHaveLength(1);
    expect(snapshot?.profiles[0]?.name).toBe("PMC");
    expect(useToastStore.getState().toast?.message).toBe("Backup exported");
  });

  it("importBackup hydrates the store and toasts on a successful read", async () => {
    const snapshot = makeSnapshot();
    vi.spyOn(manualJsonAdapter, "read").mockResolvedValue(snapshot);

    const { result } = renderHook(() => useBackupRestore());
    await act(async () => {
      await result.current.importBackup();
    });

    expect(useProgressTrackerStore.getState().profiles).toEqual(snapshot.profiles);
    expect(useProgressTrackerStore.getState().activeProfileId).toBe("p1");
    expect(useToastStore.getState().toast?.message).toBe("Backup restored");
  });

  it("importBackup is a silent no-op when read() resolves null (cancel or bad file)", async () => {
    vi.spyOn(manualJsonAdapter, "read").mockResolvedValue(null);
    useProgressTrackerStore
      .getState()
      .createProfile({ name: "PMC", mode: "PVP", faction: "BEAR", face: null });

    const { result } = renderHook(() => useBackupRestore());
    await act(async () => {
      await result.current.importBackup();
    });

    expect(useProgressTrackerStore.getState().profiles.map((p) => p.name)).toEqual(["PMC"]);
    expect(useToastStore.getState().toast).toBeNull();
  });

  it("wipeProgress resets the active profile's progress and toasts", () => {
    const profileId = useProgressTrackerStore
      .getState()
      .createProfile({ name: "PMC", mode: "PVP", faction: "BEAR", face: null });
    useProgressTrackerStore.getState().setHave("item-a", 5);

    const { result } = renderHook(() => useBackupRestore());
    act(() => {
      result.current.wipeProgress();
    });

    expect(useProgressTrackerStore.getState().progressByProfile[`${profileId}:PVP`]?.have).toEqual(
      {},
    );
    expect(useToastStore.getState().toast?.message).toBe("Progress wiped");
  });

  it("wipeProgress removes that character's per-profile browser data only", () => {
    const profileId = useProgressTrackerStore
      .getState()
      .createProfile({ name: "PMC", mode: "PVP", faction: "BEAR", face: null });
    writeStoredValue(profileStorageKey(profileId, "PVP", "thing"), "1");
    writeStoredValue(profileStorageKey(profileId, "PVE", "thing"), "1");

    const { result } = renderHook(() => useBackupRestore());
    act(() => {
      result.current.wipeProgress();
    });

    expect(readStoredValue(profileStorageKey(profileId, "PVP", "thing"))).toBe("");
    expect(readStoredValue(profileStorageKey(profileId, "PVE", "thing"))).toBe("1");
  });

  it("wipeProgress leaves browser data alone when the active mode has no character", () => {
    const profileId = useProgressTrackerStore
      .getState()
      .createProfile({ name: "PMC", mode: "PVP", faction: "BEAR", face: null });
    useProgressTrackerStore.getState().switchMode("PVE");
    writeStoredValue(profileStorageKey(profileId, "PVE", "thing"), "1");

    const { result } = renderHook(() => useBackupRestore());
    act(() => {
      result.current.wipeProgress();
    });

    expect(readStoredValue(profileStorageKey(profileId, "PVE", "thing"))).toBe("1");
  });

  it("importBackup removes browser data of profiles the backup doesn't have", async () => {
    const droppedId = useProgressTrackerStore
      .getState()
      .createProfile({ name: "Gone", mode: "PVP", faction: "BEAR", face: null });
    useProgressTrackerStore.setState((state) => ({
      profiles: [...state.profiles, { id: "p1", name: "Kept", face: null }],
    }));
    writeStoredValue(profileStorageKey(droppedId, "PVP", "thing"), "1");
    writeStoredValue(profileStorageKey("p1", "PVP", "thing"), "1");
    vi.spyOn(manualJsonAdapter, "read").mockResolvedValue(makeSnapshot());

    const { result } = renderHook(() => useBackupRestore());
    await act(async () => {
      await result.current.importBackup();
    });

    expect(readStoredValue(profileStorageKey(droppedId, "PVP", "thing"))).toBe("");
    expect(readStoredValue(profileStorageKey("p1", "PVP", "thing"))).toBe("1");
  });
});
