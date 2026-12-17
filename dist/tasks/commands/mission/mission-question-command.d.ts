import { type Command } from "commander";
import { z } from "zod";
import { type MissionScope } from "../../../hooks/mission-marker/mission-marker.schema.js";
import type { HostSession } from "../../../session-mailbox/host-session/host-session.js";
import { MissionQuestionStore } from "../../mission-question/mission-question-store.js";
import type { MissionRunKey } from "../../mission-run/mission-run.schema.js";
declare const MissionQuestionCommandPropsSchema: z.ZodObject<{
    questions: z.ZodInstanceOf<MissionQuestionStore>;
    session: z.ZodCustom<HostSession, HostSession>;
    env: z.ZodCustom<Record<string, string | undefined>, Record<string, string | undefined>>;
    runKey: z.ZodCustom<(scope: MissionScope, id: string) => MissionRunKey, (scope: MissionScope, id: string) => MissionRunKey>;
    missionId: z.ZodCustom<(id: string) => string, (id: string) => string>;
    timestamp: z.ZodCustom<() => string, () => string>;
}, z.core.$strip>;
export type MissionQuestionCommandProps = z.input<typeof MissionQuestionCommandPropsSchema>;
/**
 * The `mission question add|list|close` commands: they record, list and close
 * the questions put to a person while a mission runs, in a file of their own
 * that `mission start` and `mission stop` leave alone.
 */
export declare class MissionQuestionCommand {
    private readonly props;
    constructor(props: MissionQuestionCommandProps);
    /** Adds the `question` group to the `mission` command. */
    attach(mission: Command): void;
}
export {};
