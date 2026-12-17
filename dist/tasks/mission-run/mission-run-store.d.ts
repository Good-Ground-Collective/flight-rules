import { z } from 'zod';
import { FlightRulesHome } from '../../shared/flight-rules-home/flight-rules-home.js';
import { type MissionRun, type MissionRunKey } from './mission-run.schema.js';
declare const MissionRunStorePropsSchema: z.ZodObject<{
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    home: z.ZodDefault<z.ZodString>;
    flightRulesHome: z.ZodOptional<z.ZodInstanceOf<FlightRulesHome>>;
    trackerIdentity: z.ZodDefault<z.ZodCustom<(repositoryRoot: string) => string | undefined, (repositoryRoot: string) => string | undefined>>;
}, z.core.$strip>;
export type MissionRunStoreProps = z.input<typeof MissionRunStorePropsSchema>;
/**
 * Keeps one JSON file per started mission under
 * `<flight-rules home>/missions/runs/` (default `~/.flight-rules/missions/runs/`),
 * keyed by the tracker identity, the scope and the id, so a mission is the same
 * one from whichever directory it is read. Another person has another state
 * folder, and a file whose recorded key differs from the one asked for is ignored.
 *
 * A run stored under the earlier key, the checkout it started in, is found
 * through the checkout the caller is in when there is one, otherwise by
 * scanning both runs folders (this one and the old
 * `$XDG_STATE_HOME/flight-rules/missions/runs/`) for the scope and id. A single
 * match is rewritten under the new key and its old file removed; matches from
 * several checkouts fail with a `MissionRunError` naming them, since merging
 * them could lose a go-ahead. Only a run whose checkout reads the same tracker
 * as the key is a match, the checkout's tracker being resolved from its own
 * config like a mission's launch directory; one whose checkout reads another
 * tracker is left where it is. A checkout whose tracker cannot be resolved (it
 * was deleted, or has no usable config) still matches, so the run of a deleted
 * checkout stays recoverable.
 */
export declare class MissionRunStore {
    private readonly env;
    private readonly home;
    private readonly flightRulesHome;
    private readonly trackerIdentity;
    private readonly stateFile;
    constructor(props?: MissionRunStoreProps);
    folder(): string;
    /** `legacyRoot` is the main checkout the caller is in, where a run stored under the earlier key is looked for first. */
    read(key: MissionRunKey, legacyRoot?: string): MissionRun | undefined;
    /** Like `read`, but a run that cannot be told apart from another, such as two legacy runs for one scope, reads as absent. */
    readIfUnambiguous(key: MissionRunKey, legacyRoot?: string): MissionRun | undefined;
    write(run: MissionRun): void;
    /** Removes the run, and the one stored under the earlier key for `legacyRoot`. */
    remove(key: MissionRunKey, legacyRoot?: string): void;
    private folders;
    private legacyFolder;
    private adoptLegacy;
    private legacyMatches;
    private matching;
    private sameTracker;
    private filesIn;
    private readFile;
    private readLegacyFile;
    private pathFor;
    private legacyFileName;
    private fileName;
}
export {};
