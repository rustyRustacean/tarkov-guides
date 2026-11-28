import { notFound } from "next/navigation";

import { EventsShell } from "@/features/events/components/EventsShell";
import { PublicPresetPage } from "@/features/events/components/library/PublicPresetPage";
import { isPublicPresetId, PUBLIC_LIBRARY_PATH } from "@/features/events/lib/public-presets";

import type { Metadata } from "next";

/**
 * Not indexed: the page's content is text strangers wrote, moderated only
 * by the profanity filter and reports. The title stays generic for the same
 * reason (and so the page needs no server read).
 */
export const metadata: Metadata = {
  title: "Event preset | TarkovGuides",
  description: "A Tarkov event role preset from the public library.",
  robots: { index: false, follow: false },
};

/** Route entry for one public preset (and its owner's tools, with a manage key). */
export default async function PublicPresetRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isPublicPresetId(id)) notFound();
  return (
    <EventsShell current="Preset" trail={[{ href: PUBLIC_LIBRARY_PATH, label: "Preset library" }]}>
      <PublicPresetPage key={id} id={id} />
    </EventsShell>
  );
}
