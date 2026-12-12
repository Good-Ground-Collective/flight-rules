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
export declare class MissionSweepTargets {
    static of(launchRoot: string | undefined, ...recorded: (MissionRepository[] | undefined)[]): MissionSweepTarget[];
}
