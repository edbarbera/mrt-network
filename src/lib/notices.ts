import { daysUntil } from "./clock";
import type { Notice } from "./types";

const AHEAD = 7, SHORT = 14;
export type NoticeGroups = { /** Short changes in force today, the ones worth interrupting for */ today: Notice[]; soon: Notice[]; /** Works in force that go on for weeks or years */ ongoing: Notice[] };

/** Sorts notices by how much they matter on a service day. Finished ones, and those over a week away, are left out. */
export function groupNotices(items: Notice[], iso: string): NoticeGroups {
  const out: NoticeGroups = { today: [], soon: [], ongoing: [] };
  for (const n of [...items].sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to))) {
    if (n.to < iso || daysUntil(n.from, iso) > AHEAD) continue;
    if (n.from > iso) out.soon.push(n);
    else if (daysUntil(n.to, n.from) < SHORT) out.today.push(n);
    else out.ongoing.push(n);
  }
  return out;
}
