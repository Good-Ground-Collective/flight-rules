import type { MissionRepository } from "../../hooks/mission-marker/mission-marker.schema.js";

export interface MissionSweepTarget {
  mainCheckout: string;
  repository?: string;
}

/**
 * The main checkouts a mission's worktrees are swept in: each recorded
 * repository in the order the lists give them, then the launch root. A
 * checkout appears once, under the first entry that names it.
 */
export class MissionSweepTargets {
  static of(launchRoot: string | undefined, ...recorded: (MissionRepository[] | undefined)[]): MissionSweepTarget[] {
    const targets: MissionSweepTarget[] = [];
    const add = (mainCheckout: string, repository?: string): void => {
      if (targets.some((target) => target.mainCheckout === mainCheckout)) return;
      targets.push({ mainCheckout, ...(repository === undefined ? {} : { repository }) });
    };
    for (const entry of recorded.flatMap((entries) => entries ?? [])) add(entry.mainCheckout, entry.repository);
    if (launchRoot !== undefined) add(launchRoot);
    return targets;
  }
}
