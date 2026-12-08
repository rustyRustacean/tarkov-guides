import { GraduationCap } from "lucide-react";

import type { ReactNode } from "react";

/**
 * A teaching tip meant for the sherpa running a session, set apart from the
 * text written for the player. MDX uses it as `<SherpaNote>...</SherpaNote>`,
 * and its children keep the chapter's prose styling.
 */
export function SherpaNote({ children }: { children: ReactNode }) {
  return (
    <aside
      aria-label="Sherpa note"
      className="border-primary/40 bg-primary/5 my-6 rounded-lg border border-l-4 px-4 py-3"
    >
      <p className="not-prose text-primary mb-1 flex items-center gap-2 text-sm font-semibold">
        <GraduationCap aria-hidden="true" className="size-4 shrink-0" />
        Sherpa note
      </p>
      <div className="[&>:first-child]:mt-0 [&>:last-child]:mb-0">{children}</div>
    </aside>
  );
}
