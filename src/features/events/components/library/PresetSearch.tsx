"use client";

import { useDeferredValue, useId, useMemo, useState } from "react";

import { INPUT_CLASS, LABEL_CLASS } from "../event-ui";

import type { PublicPresetSummary } from "../../lib/public-presets";

/**
 * A name search over the library list, which arrives whole in one cached
 * response, so it's filtered here rather than asked of the server. The
 * filter runs on a deferred copy of the query, so typing stays responsive
 * on a long list.
 */
export function usePresetNameSearch(presets: readonly PublicPresetSummary[] | undefined) {
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const lowered = useMemo(
    () => (presets ?? []).map((preset) => ({ preset, name: preset.name.toLocaleLowerCase() })),
    [presets],
  );
  const shown = useMemo(() => {
    const needle = deferred.trim().toLocaleLowerCase();
    return lowered.filter(({ name }) => name.includes(needle)).map(({ preset }) => preset);
  }, [lowered, deferred]);
  return { query, setQuery, shown };
}

/** The search field that goes with {@link usePresetNameSearch}. */
export function PresetSearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex max-w-md flex-col gap-1">
      <label htmlFor={id} className={LABEL_CLASS}>
        Search presets
      </label>
      <input
        id={id}
        type="search"
        className={INPUT_CLASS}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </div>
  );
}
