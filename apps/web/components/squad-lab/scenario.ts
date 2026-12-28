/** Where a scenario's players sit, and when two what-if requests ask about the same swap. */
import type { WhatIfBody } from '@/lib/api';
import { assignmentKey, type ScenarioAssignment } from '@/lib/squad-lab-params';

/** True when two requests differ only in their what-if controls. */
export function sameSwap(a: WhatIfBody, b: WhatIfBody): boolean {
  return (
    a.teamId === b.teamId &&
    a.comp === b.comp &&
    a.slot === b.slot &&
    a.outgoingId === b.outgoingId &&
    a.incomingId === b.incomingId &&
    a.incomingComp === b.incomingComp
  );
}

const slotGroup = (slotId: string) => slotId.replace(/\d+$/, '');

/**
 * Where a link's players start. A slot that is in this team's lineup is used as named; one that is
 * not (a shadow team in another formation) falls to the first free slot of the same position group.
 */
export function placeLinkRefs(
  refs: readonly ScenarioAssignment[],
  slotIds: readonly string[],
): Record<string, string> {
  const placed: Record<string, string> = {};
  const rest: ScenarioAssignment[] = [];
  for (const r of refs) {
    if (slotIds.includes(r.slot) && !(r.slot in placed)) placed[r.slot] = assignmentKey(r);
    else rest.push(r);
  }
  for (const r of rest) {
    const free = slotIds.find((id) => slotGroup(id) === slotGroup(r.slot) && !(id in placed));
    if (free) placed[free] = assignmentKey(r);
  }
  return placed;
}
