import { z } from "zod";
import { FlightRulesHome } from "../../shared/flight-rules-home/flight-rules-home.js";
import { type SubagentHarness } from "../subagent-status/subagent-status.js";
import { type MissionMarker, type MissionMarkerPatch } from "./mission-marker.schema.js";
declare const MissionMarkerStorePropsSchema: z.ZodObject<{
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    home: z.ZodDefault<z.ZodString>;
    flightRulesHome: z.ZodOptional<z.ZodInstanceOf<FlightRulesHome>>;
}, z.core.$strip>;
export type MissionMarkerStoreProps = z.input<typeof MissionMarkerStorePropsSchema>;
/**
 * Keeps one JSON file per harness and session under
 * `<flight-rules home>/missions/markers/` (default
 * `~/.flight-rules/missions/markers/`). A marker that exists only under the old
 * `$XDG_STATE_HOME/flight-rules/missions/` is still read and moves to the new
 * folder when it is next written. A session has a file only while
 * it is running a mission, which is how the mission Stop hook knows which
 * sessions to act in. Writes go to a temp file that is renamed into place.
 */
export declare class MissionMarkerStore {
    private readonly env;
    private readonly home;
    private readonly flightRulesHome;
    constructor(props?: MissionMarkerStoreProps);
    folder(): string;
    read(harness: SubagentHarness, sessionId: string): MissionMarker | undefined;
    write(marker: MissionMarker): void;
    /** Merges the loop guard fields into an existing marker; returns undefined when the session has none. */
    update(harness: SubagentHarness, sessionId: string, patch: MissionMarkerPatch): MissionMarker | undefined;
    remove(harness: SubagentHarness, sessionId: string): void;
    private legacyFolder;
    private readFile;
    private pathFor;
    private legacyPathFor;
    private fileName;
}
export {};
