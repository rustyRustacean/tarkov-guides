"use client";

import { FileUp, Library, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Button } from "@/shared/ui/button/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card/Card";
import { TransitionLink } from "@/shared/ui/transition-link/TransitionLink";

import { useNow } from "../hooks/use-now";
import { usePublicPresets } from "../hooks/use-public-presets";
import { createEvent } from "../lib/create-event";
import { eventViewPath } from "../lib/event-code";
import { parseEventImport } from "../lib/export";
import { forgetEvent, useRememberedEvents } from "../lib/my-events-storage";
import { deleteMyPreset, myPresetEditPath, useMyPresets } from "../lib/my-presets-storage";
import { forgetPublishedPreset, usePublishedPresets } from "../lib/my-published-presets-storage";
import { PUBLIC_LIBRARY_PATH, publicPresetPath } from "../lib/public-presets";

import { formatAgo } from "./event-ui";
import { rulesLabel } from "./library/library-ui";
import { PublicPresetRow } from "./library/PublicPresetLibrary";

/** Imports can't be bigger than the create route accepts. */
const MAX_IMPORT_BYTES = 1_000_000;

function ImportButton() {
  const router = useRouter();
  const inputId = useId();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const importFile = async (file: File) => {
    setError(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setError("That file is too large to be an event export.");
      return;
    }
    const document = parseEventImport(await file.text());
    if (!document) {
      setError("That isn't an event export from this site.");
      return;
    }
    setBusy(true);
    try {
      const code = await createEvent(document);
      router.push(eventViewPath(code));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't import the event.");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <input
        id={inputId}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void importFile(file);
        }}
      />
      <Button asChild variant="outline" className="self-start">
        <label htmlFor={inputId} className="cursor-pointer">
          <FileUp className="size-4" aria-hidden="true" />
          {busy ? "Importing..." : "Import from JSON"}
        </label>
      </Button>
      {error && (
        <p role="alert" className="text-status-red text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

/** One row of a landing-page list: a name linking to its page, a detail, and one action. */
function ListRow({
  href,
  label,
  meta,
  action,
  onAction,
}: {
  href: string;
  label: string;
  meta?: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <TransitionLink
        href={href}
        className="min-w-0 flex-1 font-medium break-words hover:underline"
      >
        {label}
      </TransitionLink>
      {meta && <span className="text-muted-foreground text-xs">{meta}</span>}
      <Button size="sm" variant="ghost" onClick={onAction}>
        {action}
      </Button>
    </li>
  );
}

/** The events landing page: start or import an event, and reopen the ones this browser can edit. */
export function EventsHome() {
  const events = useRememberedEvents();
  const now = useNow(60_000);

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Run an event</CardTitle>
            <CardDescription>
              A live scoreboard for PvP, Seasonal or PvE events: teams from solo to 5-stack, your
              own point values, item bonuses and penalties. Share a view link that updates on its
              own, an edit link for co-scorers, and a stream overlay.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <TransitionLink href="/resources/events/new">
                <Plus className="size-4" aria-hidden="true" />
                Create an event
              </TransitionLink>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Start from an export</CardTitle>
            <CardDescription>
              Import an event&apos;s JSON export (from its Share tab) as a new event, to rerun a
              format or restore a backup. The original isn&apos;t touched.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ImportButton />
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="your-events" className="flex flex-col gap-3">
        <h2 id="your-events" className="font-display text-xl font-bold">
          Your events
        </h2>
        {events.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Events you create, or open with an edit link, show up here on this browser.
          </p>
        ) : (
          <ul className="border-border divide-border divide-y rounded-lg border">
            {events.map((event) => (
              <ListRow
                key={event.code}
                href={eventViewPath(event.code)}
                label={event.name}
                meta={`Added ${formatAgo(event.savedAt, now)}`}
                action="Forget"
                onAction={() => {
                  forgetEvent(event.code);
                }}
              />
            ))}
          </ul>
        )}
      </section>

      <MyPresetsSection />
      <PublishedPresetsSection />
      <LibraryTeaser />
    </div>
  );
}

/** Presets saved in this browser, for reuse in events or to share as a kit check link. */
function MyPresetsSection() {
  const presets = useMyPresets();
  return (
    <section aria-labelledby="my-presets" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="my-presets" className="font-display mr-auto text-xl font-bold">
          My presets
        </h2>
        <Button asChild variant="outline" size="sm">
          <TransitionLink href={myPresetEditPath()}>
            <Plus className="size-4" aria-hidden="true" />
            New preset
          </TransitionLink>
        </Button>
      </div>
      <p className="text-muted-foreground text-sm">
        Gear rules for a role (e.g. bolt-action specialist: no body armor, 1× Morphine). Use them in
        your events, or share one as a link so players can check their kit. Saved in this browser
        only.
      </p>
      {presets.length > 0 && (
        <ul className="border-border divide-border divide-y rounded-lg border">
          {presets.map((preset) => (
            <ListRow
              key={preset.id}
              href={myPresetEditPath(preset.id)}
              label={preset.name}
              meta={rulesLabel(preset.rules.length)}
              action="Delete"
              onAction={() => {
                deleteMyPreset(preset.id);
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** The public presets this browser can manage (it holds their manage keys). Hidden when there are none. */
function PublishedPresetsSection() {
  const published = usePublishedPresets();
  if (published.length === 0) return null;
  return (
    <section aria-labelledby="published-presets" className="flex flex-col gap-3">
      <h2 id="published-presets" className="font-display text-xl font-bold">
        Your published presets
      </h2>
      <p className="text-muted-foreground text-sm">
        Presets you published from this browser. Open one to edit or unpublish it. Forget removes
        its manage key from this browser only; without the manage link you can&apos;t manage it
        again.
      </p>
      <ul className="border-border divide-border divide-y rounded-lg border">
        {published.map((entry) => (
          <ListRow
            key={entry.id}
            href={publicPresetPath(entry.id)}
            label={entry.name}
            action="Forget"
            onAction={() => {
              forgetPublishedPreset(entry.id);
            }}
          />
        ))}
      </ul>
    </section>
  );
}

/** How many of the library's most used presets the landing page shows. */
const TEASER_SIZE = 5;

/** The public preset library's most used presets, and the way in. */
function LibraryTeaser() {
  const { data } = usePublicPresets();
  const top = (data ?? []).slice(0, TEASER_SIZE);
  return (
    <section aria-labelledby="preset-library" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="preset-library" className="font-display mr-auto text-xl font-bold">
          Preset library
        </h2>
        <Button asChild variant="outline" size="sm">
          <TransitionLink href={PUBLIC_LIBRARY_PATH}>
            <Library className="size-4" aria-hidden="true" />
            Browse the library
          </TransitionLink>
        </Button>
      </div>
      <p className="text-muted-foreground text-sm">
        Role presets other organizers shared, most used first. Open one to check a kit against it,
        save a copy to My presets, or start a role from one on your event&apos;s Presets tab.
      </p>
      {top.length > 0 && (
        <ul className="border-border divide-border divide-y rounded-lg border">
          {top.map((preset) => (
            <PublicPresetRow key={preset.id} preset={preset} />
          ))}
        </ul>
      )}
    </section>
  );
}
