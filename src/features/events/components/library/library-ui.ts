/** "Used by 3 events", or that nobody has yet, for a public preset's use count. */
export function usesLabel(uses: number): string {
  if (uses === 0) return "Not used in an event yet";
  return `Used by ${String(uses)} ${uses === 1 ? "event" : "events"}`;
}

/** "2 rules". */
export function rulesLabel(rules: number): string {
  return `${String(rules)} ${rules === 1 ? "rule" : "rules"}`;
}

/** "3 reports". */
export function reportsLabel(reports: number): string {
  return `${String(reports)} ${reports === 1 ? "report" : "reports"}`;
}
