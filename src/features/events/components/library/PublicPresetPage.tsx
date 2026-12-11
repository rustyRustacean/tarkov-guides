"use client";

import { BookmarkPlus, ClipboardCheck, EyeOff, Pencil, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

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
  useOwnedPreset,
  usePublicPreset,
  usePublicPresetCache,
} from "../../hooks/use-public-presets";
import { newId } from "../../lib/defaults";
import { kitHash, STANDALONE_KIT_PATH } from "../../lib/kit-links";
import { saveMyPreset } from "../../lib/my-presets-storage";
import {
  forgetPublishedPreset,
  publishedPresetKey,
  rememberPublishedPreset,
  usePublishedPresetKey,
} from "../../lib/my-published-presets-storage";
import { emptyKit } from "../../lib/preset-schema";
import { fetchOwnedPreset, PublicPresetError, unpublishPreset } from "../../lib/public-preset-api";
import { manageKeyFromHash, PUBLIC_LIBRARY_PATH } from "../../lib/public-presets";
import { clearUrlHash } from "../../lib/share-codec";
import { EventUnavailable } from "../EventUnavailable";
import { PresetSummary } from "../presets/PresetSummary";

import { rulesLabel, usesLabel } from "./library-ui";
import { ManageLinkField, PublishPresetDialog } from "./PublishPresetDialog";
import { ReportPresetButton } from "./ReportPresetButton";

import type { CatalogIndex } from "../../catalog/catalog-index";
import type { Preset } from "../../types";

// Only owners who press Edit need the editor, so visitors never download it.
const PresetEditor = dynamic(() => import("../presets/PresetEditor").then((m) => m.PresetEditor), {
  loading: () => <p className="text-muted-foreground text-sm">Loading the editor...</p>,
});

/** True when the server answered that this key or preset won't work, not that it couldn't check. */
function isKeyRefused(failure: unknown): failure is PublicPresetError {
  return failure instanceof PublicPresetError && (failure.status === 403 || failure.notFound);
}

/** What a failed manage link check tells the person who opened it. */
function manageLinkFailure(failure: unknown): string {
  if (isKeyRefused(failure)) {
    return failure.notFound
      ? "That preset isn't in the library any more."
      : "That manage link doesn't work for this preset.";
  }
  return "Couldn't check that manage link. Reload the page to try again.";
}

/**
 * Reads an owner's manage link, on arrival and whenever the fragment
 * changes (the link pasted into a tab already on this page fires only
 * `hashchange`). It's checked against the owner view before this browser
 * keeps it, so a wrong or malicious link can't add a broken entry or
 * replace a key that works; the check's answer also fills the owner view
 * and the remembered name. The key (`#manage=`) is then stripped from the
 * address bar, so it isn't left on screen, in a screenshot, or copied along
 * with the page's URL. Only a definite answer strips it: when the check
 * couldn't run (offline, rate limited, a server error), the link stays so a
 * reload tries again, since it may be the only copy.
 */
function useManageLinkFromHash(id: string): void {
  const cache = usePublicPresetCache(id);
  useEffect(() => {
    // Set once this page is left: the address bar then belongs to another page.
    let left = false;
    const check = () => {
      const key = manageKeyFromHash(window.location.hash);
      if (!key) return;
      if (publishedPresetKey(id) === key) {
        clearUrlHash();
        return;
      }
      fetchOwnedPreset(id, key).then(
        (owned) => {
          // A key that checks out is kept wherever the person is by now.
          rememberPublishedPreset({ id, manageKey: key, name: owned.preset.name });
          cache.seed(owned);
          if (!left) clearUrlHash();
        },
        (failure: unknown) => {
          if (left) return;
          if (isKeyRefused(failure)) clearUrlHash();
          toast({ message: manageLinkFailure(failure) });
        },
      );
    };
    check();
    // Stripping the key uses `replaceState`, which fires no `hashchange`, so this can't loop.
    window.addEventListener("hashchange", check);
    return () => {
      left = true;
      window.removeEventListener("hashchange", check);
    };
  }, [id, cache]);
}

/** Shown to an owner whose owner view failed for a reason other than the key: a retry, not "forget it". */
function OwnerViewUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-status-amber text-sm">
        Couldn&apos;t load your owner tools for this preset. Your manage link is still saved in this
        browser.
      </p>
      <Button variant="outline" className="self-start" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
/** Shown to an owner whose manage key no longer works: the preset is gone, or the key is wrong. */
function StaleManageKey({ id, gone }: { id: string; gone: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-status-amber text-sm">
        {gone
          ? "The preset you published is no longer in the library: it was unpublished, or removed by a moderator."
          : "The manage link saved in this browser doesn't work for this preset."}
      </p>
      <Button
        variant="outline"
        className="self-start"
        onClick={() => {
          forgetPublishedPreset(id);
        }}
      >
        Forget it on this browser
      </Button>
    </div>
  );
}

/**
 * One public preset's page: its rules, the use count, and what anyone can
 * do with it (check a kit, save a copy, report it). With a manage key in
 * this browser, the owner also gets their tools, read through the owner
 * view (`POST`, never the CDN-cached `GET`), which works while the preset
 * is hidden for review.
 */
export function PublicPresetPage({ id }: { id: string }) {
  useManageLinkFromHash(id);
  const manageKey = usePublishedPresetKey(id);
  const owner = useOwnedPreset(id, manageKey);
  // Set while unpublishing: the key is forgotten before the page leaves, and the
  // public read (CDN cached, so maybe stale) mustn't bring the preset back meanwhile.
  const [leaving, setLeaving] = useState(false);
  // The owner view carries everything the public read does, so owners skip it unless theirs fails.
  const visitor = usePublicPreset(id, !leaving && (manageKey === null || owner.isError));
  const { index, isPending: catalogPending } = useItemCatalog();
  const names = useNamer(index);

  const ownerFailure = owner.error instanceof PublicPresetError ? owner.error : null;
  const staleKey =
    manageKey !== null &&
    ownerFailure !== null &&
    (ownerFailure.notFound || ownerFailure.status === 403);
  const ownerUnavailable = manageKey !== null && owner.isError && !staleKey;
  const retryOwner = () => {
    void owner.refetch();
  };
  // A disabled query keeps its last data, so once the key is forgotten (here or in
  // another tab) the owner's copy must stop counting: the public read decides again.
  const owned = manageKey !== null ? owner.data : undefined;
  const data = owned ?? visitor.data;

  if (!data) {
    if (leaving)
      return <p className="text-muted-foreground">Unpublished. Back to the library...</p>;
    if (visitor.isPending || (manageKey !== null && owner.isPending)) {
      return <p className="text-muted-foreground">Loading preset...</p>;
    }
    const missing = visitor.error instanceof PublicPresetError && visitor.error.notFound;
    return (
      <div className="flex flex-col gap-6">
        <EventUnavailable
          title={missing ? "Preset not found" : "Preset unavailable"}
          body={
            missing
              ? "It isn't in the public library: its owner unpublished it, or it's hidden while a moderator reviews reports."
              : "The preset library didn't load. Try refreshing."
          }
        />
        {staleKey && <StaleManageKey id={id} gone={ownerFailure.notFound} />}
        {ownerUnavailable && <OwnerViewUnavailable onRetry={retryOwner} />}
      </div>
    );
  }

  const { preset, summary } = data;
  const status = owned?.status ?? "listed";
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-bold break-words">{preset.name}</h1>
        <p className="text-muted-foreground text-sm">
          {usesLabel(summary.uses)} · {rulesLabel(summary.rules)} · Published{" "}
          {new Date(summary.publishedAt).toLocaleDateString()}
        </p>
        {status === "hidden" && (
          <p className="text-status-amber flex items-start gap-2 text-sm">
            <EyeOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Hidden from the library until a moderator reviews it. You can still edit it; editing
            doesn&apos;t list it again.
          </p>
        )}
        {staleKey && <StaleManageKey id={id} gone={ownerFailure.notFound} />}
        {ownerUnavailable && <OwnerViewUnavailable onRetry={retryOwner} />}
      </header>

      <VisitorActions id={id} preset={preset} isOwner={owned !== undefined} />

      <Card>
        <CardContent className="pt-6">
          {catalogPending ? (
            <p className="text-muted-foreground text-sm">Loading items...</p>
          ) : (
            <PresetSummary preset={preset} index={index} names={names} />
          )}
        </CardContent>
      </Card>

      {owned && manageKey && (
        <OwnerPanel
          id={id}
          manageKey={manageKey}
          preset={preset}
          index={index}
          names={names}
          onLeavingChange={setLeaving}
        />
      )}
    </div>
  );
}

function VisitorActions({ id, preset, isOwner }: { id: string; preset: Preset; isOwner: boolean }) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        onClick={() => {
          // The standalone kit checker: the preset travels in the link, so it works on its own.
          void kitHash(emptyKit(), preset).then((hash) => {
            router.push(`${STANDALONE_KIT_PATH}${hash}`);
          });
        }}
      >
        <ClipboardCheck className="size-4" aria-hidden="true" />
        Check a kit
      </Button>
      <Button
        variant="outline"
        onClick={() => {
          saveMyPreset({ ...preset, id: newId(), sourcePublicId: id });
          toast({ message: `Saved ${preset.name} to My presets` });
        }}
      >
        <BookmarkPlus className="size-4" aria-hidden="true" />
        Save to my presets
      </Button>
      {!isOwner && <ReportPresetButton id={id} name={preset.name} />}
    </div>
  );
}

/** The owner's tools: edit (through the publish dialog's preview and check), unpublish, and the manage link. */
function OwnerPanel({
  id,
  manageKey,
  preset,
  index,
  names,
  onLeavingChange,
}: {
  id: string;
  manageKey: string;
  preset: Preset;
  index: CatalogIndex | null;
  names: ReturnType<typeof useNamer>;
  onLeavingChange: (leaving: boolean) => void;
}) {
  const router = useRouter();
  const cache = usePublicPresetCache(id);
  const [draft, setDraft] = useState<Preset | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);

  const unpublish = async () => {
    setUnpublishing(true);
    onLeavingChange(true);
    try {
      await unpublishPreset(id, manageKey);
      toast({ message: `Unpublished ${preset.name}` });
      router.push(PUBLIC_LIBRARY_PATH);
      cache.removed();
    } catch (failure) {
      toast({
        message: failure instanceof Error ? failure.message : "Couldn't unpublish. Try again.",
      });
      setUnpublishing(false);
      onLeavingChange(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>You published this preset</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {draft && index ? (
          <div className="flex flex-col gap-4">
            <PresetEditor preset={draft} onChange={setDraft} index={index} names={names} />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setDraft(null);
                }}
              >
                Cancel
              </Button>
              <Button
                onClick={() => {
                  setReviewing(true);
                }}
              >
                Review and save
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={!index}
              onClick={() => {
                setDraft(preset);
              }}
            >
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmUnpublish(true);
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Unpublish
            </Button>
          </div>
        )}

        <ManageLinkField id={id} manageKey={manageKey} />
      </CardContent>

      <PublishPresetDialog
        preset={reviewing ? draft : null}
        sourceId={id}
        index={index}
        names={names}
        target={{ id, manageKey }}
        onClose={() => {
          setReviewing(false);
        }}
        onUpdated={() => {
          setDraft(null);
        }}
      />

      <Dialog open={confirmUnpublish} onOpenChange={setConfirmUnpublish}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-words">Unpublish {preset.name}?</DialogTitle>
            <DialogDescription>
              It leaves the library and its page stops working. Events that already use it keep
              their own copy. This can&apos;t be undone, but you can publish it again later.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmUnpublish(false);
              }}
            >
              Keep it
            </Button>
            <Button
              variant="destructive"
              disabled={unpublishing}
              onClick={() => {
                void unpublish();
              }}
            >
              {unpublishing ? "Unpublishing..." : "Unpublish"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
