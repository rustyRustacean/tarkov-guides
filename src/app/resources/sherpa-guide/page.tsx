import { GuideChapterList } from "@/features/resources/components/guide/GuideChapterList";
import { ResourceItemPage } from "@/features/resources/components/ResourceItemPage";
import { getGuideChapters, type GuideSlug } from "@/features/resources/lib/guide-content";
import {
  hostedResourceMetadata,
  requireHostedResource,
} from "@/features/resources/lib/resource-metadata";

const SLUG: GuideSlug = "sherpa-guide";

export const metadata = hostedResourceMetadata(SLUG);

/** Route entry for the Sherpa Guide: a short intro and the chapter list. */
export default function SherpaGuideRoute() {
  return (
    <ResourceItemPage resource={requireHostedResource(SLUG)}>
      <div className="text-muted-foreground mb-6 flex max-w-3xl flex-col gap-3">
        {/* Placeholder intro: rewrite once the chapters are written. */}
        <p>
          Not written yet. This intro will explain what a Sherpa session is, who this guide is for,
          and how the chapters follow a session from start to finish.
        </p>
      </div>
      <GuideChapterList guideSlug={SLUG} chapters={getGuideChapters(SLUG)} />
    </ResourceItemPage>
  );
}
