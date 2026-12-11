"use client";

import { RefreshCw } from "lucide-react";

import { useEventSnapshot, EventSnapshotError } from "../hooks/use-event-snapshot";
import { useNow } from "../hooks/use-now";

import { formatAgo } from "./event-ui";
import { EventUnavailable } from "./EventUnavailable";
import { EventWorkspace } from "./EventWorkspace";

/** The view-only scoreboard: the polled snapshot, rendered read-only. */
export function EventViewer({ code }: { code: string }) {
  const { data, error, isPending, isFetching } = useEventSnapshot(code);
  const now = useNow(5_000);

  if (isPending) return <p className="text-muted-foreground">Loading scoreboard...</p>;
  if (!data) {
    const notFound = error instanceof EventSnapshotError && error.notFound;
    return (
      <EventUnavailable
        title={notFound ? "Event not found" : "Scoreboard unavailable"}
        body={
          notFound
            ? "This event doesn't exist, or its organizer deleted it. Check the link you were given."
            : "Couldn't load the scoreboard. It'll keep trying; you can also refresh the page."
        }
      />
    );
  }

  return (
    <EventWorkspace
      doc={data.document}
      code={code}
      status={
        <span className="inline-flex items-center gap-2">
          <RefreshCw
            className={`size-3.5 ${isFetching ? "motion-safe:animate-spin" : ""}`}
            aria-hidden="true"
          />
          Updates on its own · last refreshed {formatAgo(data.fetchedAt, now)}
          {error && <span className="text-status-amber"> · reconnecting</span>}
        </span>
      }
    />
  );
}
