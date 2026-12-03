"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  fetchOwnedPreset,
  fetchPublicPreset,
  fetchPublicPresets,
  PublicPresetError,
} from "../lib/public-preset-api";

import type { Preset } from "../types";

/**
 * Queries for the public preset library. None are persisted
 * (`meta: { persist: false }`): the list and pages change as people publish,
 * and the routes already sit behind a short CDN cache. No query key ever
 * holds a manage key, since query keys are what the persisted cache would
 * write to disk; the owner's query is keyed by preset id alone.
 */

const LIBRARY_KEY = ["public-presets"] as const;

function presetKey(id: string) {
  return ["public-preset", id] as const;
}

function ownedKey(id: string) {
  return ["public-preset-owner", id] as const;
}

/** What the owner's view holds. */
export type OwnedPreset = Awaited<ReturnType<typeof fetchOwnedPreset>>;

/** Retries network trouble, never an answer the server meant (404, 403 and the like). */
function retryUnlessAnswered(failureCount: number, error: Error): boolean {
  return !(error instanceof PublicPresetError && error.status >= 400) && failureCount < 2;
}

/** Every listed preset, most used first. */
export function usePublicPresets() {
  return useQuery({
    queryKey: LIBRARY_KEY,
    queryFn: ({ signal }) => fetchPublicPresets(signal),
    staleTime: 30_000,
    retry: retryUnlessAnswered,
    meta: { persist: false },
  });
}

/** One listed preset, for its public page. `enabled: false` skips it (an owner reads the owner view instead). */
export function usePublicPreset(id: string, enabled = true) {
  return useQuery({
    queryKey: presetKey(id),
    queryFn: ({ signal }) => fetchPublicPreset(id, signal),
    enabled,
    staleTime: 15_000,
    retry: retryUnlessAnswered,
    meta: { persist: false },
  });
}

/**
 * The owner's view of a preset (hidden or not), when this browser holds its
 * manage key. Each read is an uncached POST that checks the key, and only
 * the owner changes the preset (updating this cache as they do), so it isn't
 * refetched on focus.
 */
export function useOwnedPreset(id: string, manageKey: string | null) {
  return useQuery({
    queryKey: ownedKey(id),
    queryFn: ({ signal }) => {
      if (!manageKey) throw new PublicPresetError("No manage key.", 403);
      return fetchOwnedPreset(id, manageKey, signal);
    },
    enabled: manageKey !== null,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: retryUnlessAnswered,
    meta: { persist: false },
  });
}

/**
 * Cache updates for the owner's changes to preset `id`, from the answers
 * they already have rather than refetching: the public `GET` is CDN cached
 * anyway, so refetching it right after a change would only return the old
 * copy. The library list is marked stale for its next visit.
 */
export function usePublicPresetCache(id: string) {
  const queryClient = useQueryClient();
  return useMemo(() => {
    const listIsStale = () =>
      queryClient.invalidateQueries({ queryKey: LIBRARY_KEY, refetchType: "none" });
    return {
      /** The owner view, read some other way (checking a manage link). */
      seed(owned: OwnedPreset) {
        queryClient.setQueryData(ownedKey(id), owned);
      },
      /** The owner saved `preset`. */
      updated(preset: Preset) {
        queryClient.setQueryData<OwnedPreset>(ownedKey(id), (old) =>
          old
            ? {
                ...old,
                preset,
                summary: { ...old.summary, name: preset.name, rules: preset.rules.length },
              }
            : old,
        );
        queryClient.removeQueries({ queryKey: presetKey(id) });
        void listIsStale();
      },
      /** The owner unpublished it. */
      removed() {
        queryClient.removeQueries({ queryKey: presetKey(id) });
        queryClient.removeQueries({ queryKey: ownedKey(id) });
        void listIsStale();
      },
    };
  }, [queryClient, id]);
}
