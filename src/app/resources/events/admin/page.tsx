import { EventsShell } from "@/features/events/components/EventsShell";
import { EventsAdminPanel } from "@/features/events/components/library/EventsAdminPanel";

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Preset moderation | TarkovGuides",
  description: "Moderation for the Event Scoreboard's public preset library.",
  robots: { index: false, follow: false },
};

/** Route entry for preset moderation. The admin key is typed into the page, never put in the URL. */
export default function EventsAdminRoute() {
  return (
    <EventsShell current="Moderation">
      <EventsAdminPanel />
    </EventsShell>
  );
}
