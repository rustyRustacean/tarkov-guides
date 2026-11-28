"use client";

import { useDeferredValue, useId, useState } from "react";

import { TransitionLink } from "@/shared/ui/transition-link/TransitionLink";

import { usePublicPresets } from "../../hooks/use-public-presets";
import { publicPresetPath, type PublicPresetSummary } from "../../lib/public-presets";
import { INPUT_CLASS, LABEL_CLASS } from "../event-ui";

import { rulesLabel, usesLabel } from "./library-ui";

/** One preset in a library list: its name, linking to its page, with its use and rule counts. */
export function PublicPresetRow({ preset }: { preset: PublicPresetSummary }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <TransitionLink
        href={publicPresetPath(preset.id)}
        className="min-w-0 flex-1 font-medium break-words hover:underline"
      >
        {preset.name}
      </TransitionLink>
      <span className="text-muted-foreground text-xs">
        {usesLabel(preset.uses)} · {rulesLabel(preset.rules)}
      </span>
    </li>
  );
}

/**
 * The public preset library: every listed preset, most used first (the
 * server's ranking: events that used it, then name), with a name search.
 * The whole list arrives in one cached response, so searching filters it
 * here rather than asking the server again.
 */
export function PublicPresetLibrary() {
  const { data, isPending, isError } = usePublicPresets();
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const searchId = useId();
  const needle = deferredQuery.trim().toLocaleLowerCase();
  const shown = needle
    ? (data ?? []).filter((preset) => preset.name.toLocaleLowerCase().includes(needle))
    : (data ?? []);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-bold">Preset library</h1>
        <p className="text-muted-foreground max-w-3xl">
          Role presets other organizers chose to share: gear rules like &quot;bolt-action rifles
          only, no body armor&quot;. Open one to check a kit against it or save a copy to My
          presets. The most used are at the top.
        </p>
        <p className="text-muted-foreground max-w-3xl text-sm">
          To share your own, open it in{" "}
          <TransitionLink href="/resources/events#my-presets" className="text-foreground underline">
            My presets
          </TransitionLink>{" "}
          or on an event&apos;s Presets tab and press Publish. Nothing is listed until you do.
        </p>
      </header>

      <div className="flex max-w-md flex-col gap-1">
        <label htmlFor={searchId} className={LABEL_CLASS}>
          Search presets
        </label>
        <input
          id={searchId}
          type="search"
          className={INPUT_CLASS}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
      </div>

      <LibraryResults
        isPending={isPending}
        isError={isError}
        total={data?.length ?? 0}
        shown={shown}
      />
    </div>
  );
}

function LibraryResults({
  isPending,
  isError,
  total,
  shown,
}: {
  isPending: boolean;
  isError: boolean;
  total: number;
  shown: readonly PublicPresetSummary[];
}) {
  if (isPending) return <p className="text-muted-foreground">Loading presets...</p>;
  if (isError) {
    return <p className="text-status-amber">The library didn&apos;t load. Try refreshing.</p>;
  }
  if (total === 0) {
    return (
      <p className="text-muted-foreground">
        No presets are published yet. Publish one from My presets or an event&apos;s Presets tab.
      </p>
    );
  }
  if (shown.length === 0) {
    return <p className="text-muted-foreground">No presets match that search.</p>;
  }
  return (
    <ul className="border-border divide-border divide-y rounded-lg border">
      {shown.map((preset) => (
        <PublicPresetRow key={preset.id} preset={preset} />
      ))}
    </ul>
  );
}
