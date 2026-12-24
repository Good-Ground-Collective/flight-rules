import { type Command } from "commander";
import { z } from "zod";
import { type MissionScope } from "../../../hooks/mission-marker/mission-marker.schema.js";
import { MissionRunStore } from "../../mission-run/mission-run-store.js";
import type { MissionRun, MissionRunKey } from "../../mission-run/mission-run.schema.js";
declare const MissionHoldCommandPropsSchema: z.ZodObject<{
    runs: z.ZodInstanceOf<MissionRunStore>;
    runKey: z.ZodCustom<(scope: MissionScope, id: string) => MissionRunKey, (scope: MissionScope, id: string) => MissionRunKey>;
    missionId: z.ZodCustom<(id: string) => string, (id: string) => string>;
    storedRun: z.ZodCustom<(key: MissionRunKey) => MissionRun, (key: MissionRunKey) => MissionRun>;
    timestamp: z.ZodCustom<() => string, () => string>;
}, z.core.$strip>;
export type MissionHoldCommandProps = z.input<typeof MissionHoldCommandPropsSchema>;
/** The `mission hold|unhold` commands: they pause a mission's stored run and lift the pause. */
export declare class MissionHoldCommand {
    private readonly props;
    constructor(props: MissionHoldCommandProps);
    /** Adds `hold` and `unhold` to the `mission` command. */
    attach(mission: Command): void;
    private holderLogin;
    /**
     * The hold is written from outside the session that runs the mission, whose own writes can
     * overwrite it, so the run is read back and written once more if the change did not persist,
     * and the command fails if the change is still missing.
     */
    private saveHeld;
}
export {};
