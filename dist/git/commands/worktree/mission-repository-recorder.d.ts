import { z } from "zod";
import { MissionMarkerStore } from "../../../hooks/mission-marker/mission-marker-store.js";
import type { MissionScope } from "../../../hooks/mission-marker/mission-marker.schema.js";
import { MissionRunStore } from "../../../tasks/mission-run/mission-run-store.js";
import { type HostSession } from "../../../session-mailbox/host-session/host-session.js";
declare const MissionRepositoryRecorderPropsSchema: z.ZodObject<{
    runs: z.ZodDefault<z.ZodInstanceOf<MissionRunStore>>;
    markers: z.ZodDefault<z.ZodInstanceOf<MissionMarkerStore>>;
    session: z.ZodDefault<z.ZodCustom<HostSession, HostSession>>;
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    trackerIdentity: z.ZodCustom<() => string | undefined, () => string | undefined>;
}, z.core.$strip>;
export type MissionRepositoryRecorderProps = z.input<typeof MissionRepositoryRecorderPropsSchema>;
/**
 * Adds the repository a mission worktree was created in, named by its
 * `origin` remote, to the mission's stored run and to the calling session's
 * marker, once per repository. A repository without a usable origin is not
 * recorded, and the run or marker the mission does not have is left absent.
 * It never throws, writing a one-line warning to stderr when it cannot record,
 * so recording never fails a worktree that already exists.
 */
export declare class MissionRepositoryRecorder {
    private readonly runs;
    private readonly markers;
    private readonly session;
    private readonly env;
    private readonly trackerIdentity;
    constructor(props: MissionRepositoryRecorderProps);
    record(mission: {
        scope: MissionScope;
        id: string;
    }, mainCheckout: string): Promise<void>;
    private warn;
    private recordOnRun;
    private recordOnMarker;
    /** The calling session's marker, when it belongs to this mission. */
    private currentMarker;
    /**
     * Re-reads the record just before writing so a concurrent entry is merged
     * rather than overwritten, then checks the entry persisted and tries once more if it did not.
     */
    private persist;
    /** The list with `entry` appended, or undefined when the repository is already on it. */
    private withNewRepository;
    private repositoryOf;
}
export {};
