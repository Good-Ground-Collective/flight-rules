import { z } from 'zod';
import { FlightRulesHome } from '../../shared/flight-rules-home/flight-rules-home.js';
import { type MissionRun, type MissionRunKey } from './mission-run.schema.js';
declare const MissionRunStorePropsSchema: z.ZodObject<{
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    home: z.ZodDefault<z.ZodString>;
    flightRulesHome: z.ZodOptional<z.ZodInstanceOf<FlightRulesHome>>;
}, z.core.$strip>;
export type MissionRunStoreProps = z.input<typeof MissionRunStorePropsSchema>;
/**
 * Keeps one JSON file per started mission under
 * `<flight-rules home>/missions/runs/` (default `~/.flight-rules/missions/runs/`),
 * keyed by the main checkout's
 * git top level, the scope and the id. Another person has another state folder,
 * and another checkout has another top level, so a lookup never returns their
 * run. A file whose recorded key differs from the one asked for is ignored.
 * A run that exists only under the old `$XDG_STATE_HOME/flight-rules/missions/runs/`
 * is still read, and moves to the new folder when it is next written.
 */
export declare class MissionRunStore {
    private readonly env;
    private readonly home;
    private readonly flightRulesHome;
    constructor(props?: MissionRunStoreProps);
    folder(): string;
    read(key: MissionRunKey): MissionRun | undefined;
    write(run: MissionRun): void;
    remove(key: MissionRunKey): void;
    private legacyFolder;
    private readFile;
    private pathFor;
    private legacyPathFor;
    private fileName;
}
export {};
