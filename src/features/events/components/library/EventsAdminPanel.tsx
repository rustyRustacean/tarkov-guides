"use client";

import { EyeOff, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/shared/ui/badge/Badge";
import { Button } from "@/shared/ui/button/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card/Card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog/Dialog";
import { toast } from "@/shared/ui/toast/toast-store";

import { useItemCatalog } from "../../catalog/use-item-catalog";
import { useNamer } from "../../hooks/use-namer";
import {
  adminDeletePreset,
  adminListHidden,
  adminSetStatus,
  adminViewPreset,
  type ReviewEntry,
} from "../../lib/public-preset-api";
import { isPublicPresetId, publicPresetPath } from "../../lib/public-presets";
import { INPUT_CLASS, LABEL_CLASS } from "../event-ui";
import { PresetSummary } from "../presets/PresetSummary";

import { reportsLabel, rulesLabel, usesLabel } from "./library-ui";

import type { SubmitEvent } from "react";

type Review = Awaited<ReturnType<typeof adminViewPreset>>;

function failureMessage(failure: unknown, fallback: string): string {
  return failure instanceof Error ? failure.message : fallback;
}

/** A preset id from a pasted preset link (`.../presets/<id>`, maybe with a fragment) or a bare id. */
function presetIdFrom(text: string): string | null {
  const id = /([a-z2-9]{10})\/?(?:[?#].*)?$/.exec(text.trim())?.[1] ?? null;
  return isPublicPresetId(id) ? id : null;
}

/**
 * Moderation for the public preset library, behind `EVENTS_ADMIN_KEY`. The
 * key is typed in and held in this component's state only: never in
 * storage, a URL, the query cache, or a form the browser would submit, and
 * it's gone on sign out or when the tab closes. Every call sends it in the
 * request body.
 */
export function EventsAdminPanel() {
  const [session, setSession] = useState<{ key: string; hidden: ReviewEntry[] } | null>(null);
  if (!session) {
    return (
      <SignIn
        onSignedIn={(key, hidden) => {
          setSession({ key, hidden });
        }}
      />
    );
  }
  return (
    <Moderation
      adminKey={session.key}
      initialHidden={session.hidden}
      onSignOut={() => {
        setSession(null);
      }}
    />
  );
}

function SignIn({ onSignedIn }: { onSignedIn: (key: string, hidden: ReviewEntry[]) => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSignedIn(typed, await adminListHidden(typed));
    } catch (failure) {
      setError(failureMessage(failure, "Couldn't sign in. Try again."));
      setBusy(false);
    }
  };

  return (
    <Card className="max-w-lg">
      <CardHeader>
        <CardTitle>Preset moderation</CardTitle>
      </CardHeader>
      <CardContent>
        {/* No action or method, and the field has no name: nothing here can end up in a URL. */}
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <label htmlFor="events-admin-key" className={LABEL_CLASS}>
            Admin key
          </label>
          <input
            id="events-admin-key"
            type="password"
            autoComplete="off"
            className={INPUT_CLASS}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
          />
          {error && (
            <p role="alert" className="text-status-red text-sm">
              {error}
            </p>
          )}
          <Button type="submit" className="self-start" disabled={busy || !typed}>
            {busy ? "Signing in..." : "Sign in"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function Moderation({
  adminKey,
  initialHidden,
  onSignOut,
}: {
  adminKey: string;
  initialHidden: ReviewEntry[];
  onSignOut: () => void;
}) {
  const [hidden, setHidden] = useState(initialHidden);
  const [review, setReview] = useState<Review | null>(null);
  const [lookup, setLookup] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  /**
   * Runs one admin call. A change (`refresh`) then reloads the hidden list,
   * on its own, so a failed reload never reports a change that worked as
   * failed.
   */
  const run = async (work: () => Promise<void>, fallback: string, refresh: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (failure) {
      setError(failureMessage(failure, fallback));
      setBusy(false);
      return;
    }
    if (refresh) {
      try {
        setHidden(await adminListHidden(adminKey));
      } catch {
        setError("Done, but the hidden list didn't refresh. Sign in again to reload it.");
      }
    }
    setBusy(false);
  };

  const open = (id: string) =>
    run(
      async () => {
        setReview(await adminViewPreset(adminKey, id));
      },
      "Couldn't load that preset.",
      false,
    );

  const setStatus = (id: string, action: "hide" | "restore") =>
    run(
      async () => {
        await adminSetStatus(adminKey, id, action);
        // Known without asking again: restoring lists it and clears its reports.
        setReview((current) =>
          current?.entry.id === id
            ? {
                ...current,
                status: action === "hide" ? "hidden" : "listed",
                entry: action === "restore" ? { ...current.entry, reports: 0 } : current.entry,
              }
            : current,
        );
        toast({ message: action === "hide" ? "Hidden from the library" : "Listed again" });
      },
      "Couldn't change it. Try again.",
      true,
    );

  const remove = async (id: string) => {
    // Closed whatever happens, so a failure shows on the page instead of behind the dialog.
    setConfirmDelete(false);
    await run(
      async () => {
        await adminDeletePreset(adminKey, id);
        setReview(null);
        toast({ message: "Deleted" });
      },
      "Couldn't delete it. Try again.",
      true,
    );
  };
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display mr-auto text-3xl font-bold">Preset moderation</h1>
        <Button variant="outline" onClick={onSignOut}>
          Sign out
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-status-red text-sm">
          {error}
        </p>
      )}

      <section aria-labelledby="hidden-presets" className="flex flex-col gap-3">
        <h2 id="hidden-presets" className="font-display text-xl font-bold">
          Hidden, waiting for review
        </h2>
        <p className="text-muted-foreground text-sm">
          Presets reported by three different people, or hidden here. Restoring lists one again and
          clears its reports.
        </p>
        {hidden.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nothing to review.</p>
        ) : (
          <ul className="border-border divide-border divide-y rounded-lg border">
            {hidden.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1 font-medium break-words">{entry.name}</span>
                <span className="text-muted-foreground text-xs">
                  {reportsLabel(entry.reports)} · {usesLabel(entry.uses)}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    void open(entry.id);
                  }}
                >
                  Review
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form
        className="flex max-w-xl flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const id = presetIdFrom(lookup);
          if (id) void open(id);
          else setError("That isn't a preset link or id.");
        }}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="events-admin-lookup" className={LABEL_CLASS}>
            Preset link or id
          </label>
          <input
            id="events-admin-lookup"
            className={INPUT_CLASS}
            value={lookup}
            onChange={(event) => {
              setLookup(event.target.value);
            }}
          />
        </div>
        <Button type="submit" variant="outline" disabled={busy || !lookup.trim()}>
          Look up
        </Button>
      </form>

      {review && (
        <ReviewCard
          review={review}
          busy={busy}
          onHide={() => void setStatus(review.entry.id, "hide")}
          onRestore={() => void setStatus(review.entry.id, "restore")}
          onDelete={() => {
            setConfirmDelete(true);
          }}
        />
      )}

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-words">Delete {review?.entry.name}?</DialogTitle>
            <DialogDescription>
              It&apos;s removed from the library for good, and its owner can&apos;t restore it.
              Events that already use it keep their own copy.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmDelete(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                if (review) void remove(review.entry.id);
              }}
            >
              Delete for good
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ReviewCard({
  review,
  busy,
  onHide,
  onRestore,
  onDelete,
}: {
  review: Review;
  busy: boolean;
  onHide: () => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const { index } = useItemCatalog();
  const names = useNamer(index);
  const { entry, status, preset } = review;
  return (
    <Card>
      <CardHeader className="flex flex-col gap-2">
        <CardTitle className="break-words">{entry.name}</CardTitle>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={status === "hidden" ? "amber" : "green"}>
            {status === "hidden" ? "Hidden" : "Listed"}
          </Badge>
          <span className="text-muted-foreground">
            {reportsLabel(entry.reports)} · {usesLabel(entry.uses)} · {rulesLabel(entry.rules)}
          </span>
          {status === "listed" && (
            <a
              href={publicPresetPath(entry.id)}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline"
            >
              Open its page
            </a>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {preset ? (
          <PresetSummary preset={preset} index={index} names={names} />
        ) : (
          <p className="text-status-amber text-sm">Its content is missing or damaged.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {status === "listed" ? (
            <Button variant="outline" disabled={busy} onClick={onHide}>
              <EyeOff className="size-4" aria-hidden="true" />
              Hide
            </Button>
          ) : (
            <Button variant="outline" disabled={busy} onClick={onRestore}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Restore
            </Button>
          )}
          <Button variant="destructive" disabled={busy} onClick={onDelete}>
            <Trash2 className="size-4" aria-hidden="true" />
            Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
