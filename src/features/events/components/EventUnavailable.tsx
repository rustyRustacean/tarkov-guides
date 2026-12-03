import { TransitionLink } from "@/shared/ui/transition-link/TransitionLink";

/**
 * Shown in place of an event, preset or kit check that's missing, deleted
 * or unreachable. Its own file, so pages that only need this message don't
 * pull in the scoreboard workspace.
 */
export function EventUnavailable({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex max-w-xl flex-col gap-3">
      <h1 className="font-display text-3xl font-bold">{title}</h1>
      <p className="text-muted-foreground">{body}</p>
      <TransitionLink href="/resources/events" className="text-primary text-sm underline">
        Back to events
      </TransitionLink>
    </div>
  );
}
