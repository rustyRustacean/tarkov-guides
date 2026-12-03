"use client";

import { Copy } from "lucide-react";
import { useSyncExternalStore } from "react";

import { copyToClipboard } from "@/shared/lib/clipboard";
import { Button } from "@/shared/ui/button/Button";
import { toast } from "@/shared/ui/toast/toast-store";

import { INPUT_CLASS } from "./event-ui";

function subscribeNever(): () => void {
  return () => undefined;
}

/** The page's origin once mounted ("" during SSR), for showing and copying full links. */
export function useOrigin(): string {
  return useSyncExternalStore(
    subscribeNever,
    () => window.location.origin,
    () => "",
  );
}

/**
 * A link shown in a read-only field (selected on focus) with a Copy button,
 * for the links the events pages hand out: view, edit and overlay links,
 * and a preset's manage link.
 */
export function CopyLinkField({ label, url }: { label: string; url: string }) {
  return (
    <div className="flex gap-2">
      <input
        readOnly
        aria-label={label}
        className={`${INPUT_CLASS} font-mono text-xs`}
        value={url}
        onFocus={(event) => {
          event.target.select();
        }}
      />
      <Button
        variant="outline"
        onClick={() => {
          void copyToClipboard(url).then((ok) => {
            toast({
              message: ok ? `${label} copied` : "Couldn't copy. Select the link and copy it.",
            });
          });
        }}
      >
        <Copy className="size-4" aria-hidden="true" />
        Copy
      </Button>
    </div>
  );
}
