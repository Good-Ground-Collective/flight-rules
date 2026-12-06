import { z } from "zod";
import { type SubagentHarness } from "../subagent-status/subagent-status.js";
import { type MissionMarker, type MissionMarkerPatch } from "./mission-marker.schema.js";
declare const MissionMarkerStorePropsSchema: z.ZodObject<{
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    home: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
export type MissionMarkerStoreProps = z.input<typeof MissionMarkerStorePropsSchema>;
/**
 * Keeps one JSON file per harness and session under
 * `$XDG_STATE_HOME/flight-rules/missions/` (default
 * `~/.local/state/flight-rules/missions/`). A session has a file only while
 * it is running a mission, which is how the mission Stop hook knows which
 * sessions to act in. Writes go to a temp file that is renamed into place.
 */
export declare class MissionMarkerStore {
    private readonly env;
    private readonly home;
    constructor(props?: MissionMarkerStoreProps);
    folder(): string;
    read(harness: SubagentHarness, sessionId: string): MissionMarker | undefined;
    write(marker: MissionMarker): void;
    /** Merges the loop guard fields into an existing marker; returns undefined when the session has none. */
    update(harness: SubagentHarness, sessionId: string, patch: MissionMarkerPatch): MissionMarker | undefined;
    remove(harness: SubagentHarness, sessionId: string): void;
    private pathFor;
}
export {};
