import { EventsShell } from "@/features/events/components/EventsShell";
import { PublicPresetLibrary } from "@/features/events/components/library/PublicPresetLibrary";

import type { Metadata } from "next";

/**
 * Indexed, unlike the other events pages: the list is ours (title, intro),
 * and people should be able to find it. Each preset's own page, where the
 * text strangers wrote is the content, is not.
 */
export const metadata: Metadata = {
  title: "Event preset library | TarkovGuides",
  description:
    "Tarkov event role presets shared by organizers: gear bans, allowed weapons, quantity caps and stat limits, ranked by how many events used each.",
};

/** Route entry for the public preset library. */
export default function PresetLibraryRoute() {
  return (
    <EventsShell current="Preset library">
      <PublicPresetLibrary />
    </EventsShell>
  );
}
