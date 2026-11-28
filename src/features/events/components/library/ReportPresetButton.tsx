"use client";

import { Flag } from "lucide-react";
import { useState } from "react";

import { Button } from "@/shared/ui/button/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog/Dialog";

import { reportPreset } from "../../lib/public-preset-api";

/**
 * Reports a public preset, after a confirm. The server counts one report
 * per reporter and hides the preset after three; its answer is the same
 * either way, so this just thanks the reporter. Nothing is stored: after a
 * reload the button is back, and a repeat report from the same place counts
 * for nothing.
 */
export function ReportPresetButton({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (done) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        Reported. Thanks: presets several people report are hidden until a moderator looks.
      </p>
    );
  }

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      await reportPreset(id);
      setOpen(false);
      setDone(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't send the report. Try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Flag className="size-4" aria-hidden="true" />
        Report
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-words">Report {name}?</DialogTitle>
            <DialogDescription>
              Report it if its name, description or notes are offensive, or it&apos;s spam. Once
              several people report it, it&apos;s hidden until a moderator reviews it.
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-status-red text-sm">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={sending}
              onClick={() => {
                void send();
              }}
            >
              {sending ? "Reporting..." : "Report"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
