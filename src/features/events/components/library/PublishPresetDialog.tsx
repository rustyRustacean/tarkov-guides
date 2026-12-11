"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Globe } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/shared/ui/button/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog/Dialog";
import { toast } from "@/shared/ui/toast/toast-store";
import { TransitionLink } from "@/shared/ui/transition-link/TransitionLink";

import { cachePublicPresetUpdate } from "../../hooks/use-public-presets";
import {
  forgetPublishedPreset,
  publishedCopyOf,
  usePublishedPresets,
} from "../../lib/my-published-presets-storage";
import {
  publishPreset,
  PublicPresetError,
  updatePublishedPreset,
} from "../../lib/public-preset-api";
import { publicPresetManagePath, publicPresetPath } from "../../lib/public-presets";
import { CopyLinkField, useOrigin } from "../CopyLinkField";
import { PresetSummary } from "../presets/PresetSummary";

import type { CatalogIndex } from "../../catalog/catalog-index";
import type { PreparedPreset } from "../../lib/publish-check";
import type { Preset } from "../../types";
import type { RuleLineNames } from "../presets/RuleLine";

/** A published preset to update, and the key that allows it. */
interface PublishTarget {
  id: string;
  manageKey: string;
}

interface PublishPresetDialogProps {
  /** The preset to publish; `null` keeps the dialog closed. */
  preset: Preset | null;
  /** The local preset it comes from (My presets or an event's role preset), remembered with the published copy. */
  sourceId: string;
  index: CatalogIndex | null;
  names: RuleLineNames;
  onClose: () => void;
  /** Update this published preset, with no choice offered (the owner's Edit on the preset's page). */
  target?: PublishTarget;
  /** Called after an update is saved (and the preset page's cached copies are updated). */
  onUpdated?: (preset: Preset) => void;
}

/**
 * The only way a preset goes public: an explicit Publish, after a preview
 * of exactly what will be listed. The dialog runs the server's own check
 * (`publish-check.ts`, loaded when the dialog opens, since it carries the
 * profanity filter) so a name the filter blocks is caught before anything
 * is sent, and the preview shows the cleaned preset the server would store.
 *
 * Publishing returns a manage key once; the dialog shows the manage link
 * with a warning, and this browser remembers it. A preset this browser
 * already published (same `sourceId`) gets "Update published copy" first,
 * so pressing Publish twice doesn't put two copies in the library.
 */
export function PublishPresetDialog(props: PublishPresetDialogProps) {
  const { preset, onClose } = props;
  // Closing mid-request would lose the one-time manage link, so it's blocked while sending.
  const [sending, setSending] = useState(false);
  return (
    <Dialog
      open={preset !== null}
      onOpenChange={(open) => {
        if (!open && !sending) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        {preset && <PublishBody {...props} preset={preset} onSendingChange={setSending} />}
      </DialogContent>
    </Dialog>
  );
}

function sendLabel(updating: boolean, busy: boolean): string {
  if (updating) return busy ? "Updating..." : "Update published copy";
  return busy ? "Publishing..." : "Publish";
}

type Phase =
  { kind: "review" } | { kind: "sending" } | { kind: "published"; id: string; manageKey: string };

function PublishBody({
  preset,
  sourceId,
  index,
  names,
  onClose,
  target,
  onUpdated,
  onSendingChange,
}: PublishPresetDialogProps & { preset: Preset; onSendingChange: (sending: boolean) => void }) {
  const queryClient = useQueryClient();
  const published = usePublishedPresets();
  // With a target there's no choice to offer; otherwise, this browser's earlier copy, if any.
  const copy = target ? undefined : publishedCopyOf(published, sourceId);
  const existing = target ?? copy;
  const [check, setCheck] = useState<PreparedPreset | null>(null);
  const [separate, setSeparate] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "review" });
  const [error, setError] = useState<string | null>(null);
  const updating = existing !== undefined && !separate;

  useEffect(() => {
    let cancelled = false;
    import("../../lib/publish-check").then(
      ({ preparePresetForPublishing }) => {
        // The placeholder id matches the server's first check; the server assigns the real one.
        if (!cancelled) setCheck(preparePresetForPublishing(preset, "pending"));
      },
      () => {
        if (!cancelled)
          setError("Couldn't load the publish check. Refresh the page and try again.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [preset]);

  if (phase.kind === "published") {
    return <PublishedNotice id={phase.id} manageKey={phase.manageKey} onClose={onClose} />;
  }

  const ready = check?.ok === true ? check.preset : null;
  const shown = ready ?? preset;
  const send = async () => {
    if (!ready) return;
    setError(null);
    setPhase({ kind: "sending" });
    onSendingChange(true);
    try {
      if (updating) {
        const updated = await updatePublishedPreset(existing.id, existing.manageKey, ready);
        cachePublicPresetUpdate(queryClient, existing.id, updated);
        toast({ message: `Updated ${updated.name}. The library shows it within a minute.` });
        onUpdated?.(updated);
        onClose();
        return;
      }
      setPhase({ kind: "published", ...(await publishPreset(ready, sourceId)) });
    } catch (failure) {
      if (updating && failure instanceof PublicPresetError && failure.notFound && !target) {
        // Unpublished elsewhere, or removed by an admin: this browser's entry is stale.
        forgetPublishedPreset(existing.id);
        setError("The copy you published is no longer in the library. Publish it again below.");
      } else {
        setError(failure instanceof Error ? failure.message : "Couldn't publish. Try again.");
      }
      setPhase({ kind: "review" });
    } finally {
      onSendingChange(false);
    }
  };

  const busy = phase.kind === "sending";
  const problem = check?.ok === false ? check.rejection.reason : error;

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {updating ? "Update the published preset?" : "Publish to the public library?"}
        </DialogTitle>
        <DialogDescription>
          {updating
            ? "Everything below replaces what the library shows now. Events that already use it keep their own copy."
            : "Everything below becomes public: anyone can read it, use it in their events, and report it. It stays listed until you unpublish it."}
        </DialogDescription>
      </DialogHeader>

      {copy && (
        <p className="text-muted-foreground text-sm">
          You published this preset before, as {copy.name}.{" "}
          {separate
            ? "This publishes a second, separate copy."
            : "Updating keeps one copy in the library."}
        </p>
      )}

      <div className="border-border flex flex-col gap-2 rounded-md border p-3">
        <p className="font-semibold break-words">{shown.name}</p>
        <PresetSummary preset={shown} index={index} names={names} />
      </div>

      {problem && (
        <p role="alert" className="text-status-red text-sm">
          {problem}
        </p>
      )}

      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        {updating && copy && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setSeparate(true);
              setError(null);
            }}
          >
            Publish as a separate preset
          </Button>
        )}
        <Button
          disabled={!ready || busy}
          onClick={() => {
            void send();
          }}
        >
          <Globe className="size-4" aria-hidden="true" />
          {sendLabel(updating, busy)}
        </Button>
      </DialogFooter>
    </>
  );
}

/** After publishing: the manage link, shown with a copy button and a warning. */
function PublishedNotice({
  id,
  manageKey,
  onClose,
}: {
  id: string;
  manageKey: string;
  onClose: () => void;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Published</DialogTitle>
        <DialogDescription>It&apos;s in the public library now.</DialogDescription>
      </DialogHeader>
      <ManageLinkField id={id} manageKey={manageKey} />
      <DialogFooter>
        <Button asChild variant="outline">
          <TransitionLink href={publicPresetPath(id)} onClick={onClose}>
            View it
          </TransitionLink>
        </Button>
        <Button onClick={onClose}>Done</Button>
      </DialogFooter>
    </>
  );
}

/** The owner's manage link, with a copy button and what it grants. Shared with the preset page. */
export function ManageLinkField({ id, manageKey }: { id: string; manageKey: string }) {
  const origin = useOrigin();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-status-amber text-sm">
        This is your manage link: anyone with it can edit or unpublish the preset, so don&apos;t
        post it. It&apos;s saved in this browser; keep a copy to manage the preset from another
        device.
      </p>
      <CopyLinkField
        label="Manage link"
        url={`${origin}${publicPresetManagePath(id, manageKey)}`}
      />
    </div>
  );
}
