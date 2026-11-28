import { Fragment } from "react";

import { TransitionLink } from "@/shared/ui/transition-link/TransitionLink";

import type { ReactNode } from "react";

/** A breadcrumb level between Event Scoreboard and the current page. */
interface EventsCrumb {
  href: string;
  label: string;
}

/**
 * Page frame for the events pages below the landing page (new event, an
 * event's scoreboard, the preset library): the same breadcrumb trail as
 * every hosted resource, extended with the Event Scoreboard level and any
 * `trail` levels below it, and the wide column.
 */
export function EventsShell({
  current,
  trail = [],
  children,
}: {
  current: string;
  trail?: readonly EventsCrumb[];
  children: ReactNode;
}) {
  const crumbs: readonly EventsCrumb[] = [
    { href: "/", label: "Home" },
    { href: "/resources", label: "Resources" },
    { href: "/resources/events", label: "Event Scoreboard" },
    ...trail,
  ];
  return (
    <div className="mx-auto max-w-[96rem] px-4 py-12">
      <nav aria-label="Breadcrumb" className="text-muted-foreground mb-6 text-sm">
        <ol className="flex flex-wrap items-center gap-2">
          {crumbs.map((crumb) => (
            <Fragment key={crumb.href}>
              <li>
                <TransitionLink
                  href={crumb.href}
                  className="hover:text-foreground transition-colors"
                >
                  {crumb.label}
                </TransitionLink>
              </li>
              <li aria-hidden="true">/</li>
            </Fragment>
          ))}
          <li aria-current="page" className="text-foreground">
            {current}
          </li>
        </ol>
      </nav>
      {children}
    </div>
  );
}
