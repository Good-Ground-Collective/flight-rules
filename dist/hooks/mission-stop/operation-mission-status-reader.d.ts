import { type MissionSnapshot } from "@good-ground-collective/agentic-communication-standards";
import type { MissionScope } from "../mission-marker/mission-marker.schema.js";
/**
 * Computes mission status in-process through the `mission-status` operation,
 * resolving config, tracker and git for the repository the mission started
 * in rather than the hook's working directory. Nothing is loaded until
 * `read` runs, so sessions without a mission never pay for it.
 */
export declare class OperationMissionStatusReader {
    read(scope: MissionScope, id: string, cwd: string): Promise<MissionSnapshot>;
}
