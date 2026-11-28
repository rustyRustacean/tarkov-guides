"use client";

import { Library } from "lucide-react";
import { useState } from "react";

import { Button } from "@/shared/ui/button/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog/Dialog";

import { usePublicPresets } from "../../hooks/use-public-presets";
import { adoptPublicPreset } from "../../lib/public-preset-api";
import { publicPresetPath } from "../../lib/public-presets";

import { rulesLabel, usesLabel } from "./library-ui";
import { PresetSearchField, usePresetNameSearch } from "./PresetSearch";

import type { Preset } from "../../types";

/**
 * "Start from the public library" on an event's Presets tab: pick a listed
 * preset, and the adopt route returns a copy (counting the use once for
 * this event, with its edit key) that `onAdopt` adds to the event. Adopting
 * reads Liveblocks directly, never the cached list, so a preset hidden
 * since the list loaded is refused rather than copied.
 */
export function PublicLibraryPicker({
  code,
  editKey,
  onAdopt,
}: {
  code: string;
  editKey: string;
  onAdopt: (preset: Preset) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Library className="size-4" aria-hidden="true" />
        Start from the public library
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          {open && (
            <PickerBody
              code={code}
              editKey={editKey}
              onAdopt={(preset) => {
                onAdopt(preset);
                setOpen(false);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PickerBody({
  code,
  editKey,
  onAdopt,
}: {
  code: string;
  editKey: string;
  onAdopt: (preset: Preset) => void;
}) {
  const { data, isPending, isError } = usePublicPresets();
  const { query, setQuery, shown } = usePresetNameSearch(data);
  const [adopting, setAdopting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const adopt = async (presetId: string) => {
    setAdopting(presetId);
    setError(null);
    try {
      const { preset } = await adoptPublicPreset(code, editKey, presetId);
      onAdopt(preset);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't add it. Try again.");
    } finally {
      setAdopting(null);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Start from the public library</DialogTitle>
        <DialogDescription>
          The event gets its own copy, which you can edit freely; the published preset doesn&apos;t
          change. Using one counts toward its rank in the library, once per event.
        </DialogDescription>
      </DialogHeader>
      <PresetSearchField value={query} onChange={setQuery} />
      {error && (
        <p role="alert" className="text-status-red text-sm">
          {error}
        </p>
      )}
      {isPending && <p className="text-muted-foreground text-sm">Loading presets...</p>}
      {isError && (
        <p className="text-status-amber text-sm">The library didn&apos;t load. Try again later.</p>
      )}
      {data && shown.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {data.length === 0 ? "No presets are published yet." : "No presets match that search."}
        </p>
      )}
      {shown.length > 0 && (
        <ul className="border-border divide-border divide-y rounded-lg border">
          {shown.map((preset) => (
            <li key={preset.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <div className="flex min-w-0 flex-1 flex-col">
                {/* A new tab, so looking at a preset doesn't leave the event. */}
                <a
                  href={publicPresetPath(preset.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium break-words hover:underline"
                >
                  {preset.name}
                </a>
                <span className="text-muted-foreground text-xs">
                  {usesLabel(preset.uses)} · {rulesLabel(preset.rules)}
                </span>
              </div>
              <Button
                size="sm"
                disabled={adopting !== null}
                onClick={() => {
                  void adopt(preset.id);
                }}
              >
                {adopting === preset.id ? "Adding..." : "Use it"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
